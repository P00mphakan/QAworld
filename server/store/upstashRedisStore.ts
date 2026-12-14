import crypto from 'node:crypto';
import { LIMITS, POLL_INTERVALS } from '../../shared/constants.js';
import { wordKey } from '../../shared/normalize.js';
import type {
  AnalyticsSnapshot,
  Deck,
  DeckId,
  DeckSummary,
  FeedItem,
  FolderId,
  GeoActivityItem,
  MultipleChoiceAggregate,
  MySlideStatus,
  OptionId,
  Participant,
  ParticipantId,
  ProjectFolder,
  ProjectLogEntry,
  QaAggregate,
  QaSlide,
  QaUpvoteResponse,
  RoomCode,
  SessionId,
  Slide,
  SlideAggregate,
  SlideId,
  SubmissionId,
  SubmissionRecord,
  SubmitResponse,
  TypeAnswerAggregate,
  TypeAnswerSlide,
  UserAccount,
  UserId,
  WordCloudAggregate,
} from '../../shared/types.js';
import { AppError } from '../errors.js';
import { buildDeckResultsSummary } from '../resultsSummary.js';
import {
  buildLeaderboardAggregate,
  buildOpenEndedAggregate,
  buildPinOnImageAggregate,
  buildQaAggregate,
  buildTypeAnswerAggregate,
} from './aggregates.js';
import { computeQuizPoints, computeSubmissionScore, isTypeAnswerMatch } from './scoring.js';
import type {
  DataStore,
  SessionStats,
  StoredUser,
  SubmissionQuery,
  SubmitCommand,
  SubmitOutcome,
  WordRespondentsResult,
} from './types.js';

const TTL_30D = 30 * 24 * 60 * 60;

interface UpstashResponse<T = unknown> {
  result?: T;
  error?: string;
}

const CREATE_USER_LUA = `
local usersKey = KEYS[1]
local emailKey = KEYS[2]
local unameKey = KEYS[3]
local uid = ARGV[1]
local email = ARGV[2]
local uname = ARGV[3]
local userJson = ARGV[4]

if redis.call('HEXISTS', emailKey, email) == 1 then
  return cjson.encode({ err = 'EMAIL_TAKEN' })
end
if redis.call('HEXISTS', unameKey, uname) == 1 then
  return cjson.encode({ err = 'USERNAME_TAKEN' })
end
redis.call('HSET', usersKey, uid, userJson)
redis.call('HSET', emailKey, email, uid)
redis.call('HSET', unameKey, uname, uid)
return cjson.encode({ ok = true })
`;

const UPDATE_USER_EMAIL_LUA = `
local usersKey = KEYS[1]
local emailKey = KEYS[2]
local uid = ARGV[1]
local newEmail = ARGV[2]

local raw = redis.call('HGET', usersKey, uid)
if not raw then
  return cjson.encode({ err = 'NOT_FOUND' })
end
local user = cjson.decode(raw)
local oldEmail = string.lower(user.email or '')
if oldEmail ~= newEmail then
  local existingUid = redis.call('HGET', emailKey, newEmail)
  if existingUid and existingUid ~= uid then
    return cjson.encode({ err = 'EMAIL_TAKEN' })
  end
  if oldEmail ~= '' then
    redis.call('HDEL', emailKey, oldEmail)
  end
  redis.call('HSET', emailKey, newEmail, uid)
end
user.email = newEmail
user.emailVerified = false
local updatedJson = cjson.encode(user)
redis.call('HSET', usersKey, uid, updatedJson)
return cjson.encode({ ok = true, user = updatedJson })
`;

const SAVE_DECK_LUA = `
local deckKey = KEYS[1]
local verKey = KEYS[2]
local expected = ARGV[1]
local newJson = ARGV[2]

local oldRaw = redis.call('GET', deckKey)
local oldCode = ''
if expected ~= '' then
  if not oldRaw then
    return cjson.encode({ err = 'DECK_NOT_FOUND' })
  end
  local oldDeck = cjson.decode(oldRaw)
  oldCode = oldDeck.roomCode or ''
  if tostring(oldDeck.version) ~= expected then
    return cjson.encode({ err = 'VERSION_CONFLICT', current = oldRaw })
  end
elseif oldRaw then
  local oldDeck = cjson.decode(oldRaw)
  oldCode = oldDeck.roomCode or ''
end

redis.call('SET', deckKey, newJson)
local ver = redis.call('INCR', verKey)
return cjson.encode({ ok = true, oldCode = oldCode, ver = ver })
`;

const SUBMIT_MC_LUA = `
local pKey = KEYS[1]
local cidKey = KEYS[2]
local mcKey = KEYS[3]
local mcaKey = KEYS[4]
local subKey = KEYS[5]
local subiKey = KEYS[6]
local suballKey = KEYS[7]
local feedKey = KEYS[8]
local verKey = KEYS[9]
local onlineKey = KEYS[10]

local deckId = ARGV[1]
local sessionId = ARGV[2]
local slideId = ARGV[3]
local pid = ARGV[4]
local fallbackName = ARGV[5]
local cid = ARGV[6]
local submissionId = ARGV[7]
local nowMs = tonumber(ARGV[8])
local allowChange = ARGV[9] == '1'
local showNames = ARGV[10] == '1'
local choiceIds = cjson.decode(ARGV[11])
local choiceLabels = cjson.decode(ARGV[12])
local maxParticipants = tonumber(ARGV[13])
local ttl = tonumber(ARGV[14])
local responseMs = tonumber(ARGV[15])
local isCorrectArg = ARGV[16]
local pointsArg = tonumber(ARGV[17])
local slideTypeArg = ARGV[18] or 'multiple_choice'

local pRaw = redis.call('HGET', pKey, pid)
local pName = fallbackName
if not pRaw then
  if redis.call('HLEN', pKey) >= maxParticipants then
    return cjson.encode({ err = 'ROOM_FULL' })
  end
  local pObj = { id = pid, sessionId = sessionId, name = fallbackName, joinedAt = nowMs, lastSeenAt = nowMs }
  redis.call('HSET', pKey, pid, cjson.encode(pObj))
else
  local pObj = cjson.decode(pRaw)
  pName = pObj.name or fallbackName
  pObj.lastSeenAt = nowMs
  redis.call('HSET', pKey, pid, cjson.encode(pObj))
end

local cidRaw = redis.call('GET', cidKey)
local cidCache = { order = {}, map = {} }
if cidRaw then
  cidCache = cjson.decode(cidRaw)
  if cidCache.map and cidCache.map[cid] then
    return cjson.encode({ replay = true, response = cidCache.map[cid] })
  end
end

local prevRaw = redis.call('HGET', mcaKey, pid)
local supersedes = nil
if prevRaw then
  if not allowChange then
    return cjson.encode({ err = 'ALREADY_ANSWERED' })
  end
  local prev = cjson.decode(prevRaw)
  supersedes = prev.submissionId
  if supersedes then
    local oldSubRaw = redis.call('HGET', subKey, supersedes)
    if oldSubRaw then
      local oldSub = cjson.decode(oldSubRaw)
      oldSub.replaced = true
      redis.call('HSET', subKey, supersedes, cjson.encode(oldSub))
    end
  end
  if prev.choiceIds then
    for _, oid in ipairs(prev.choiceIds) do
      redis.call('HINCRBY', mcKey, oid, -1)
      redis.call('HINCRBY', mcKey, '_sel', -1)
    end
  end
  if prev.isCorrect then
    redis.call('HINCRBY', mcKey, '_cor', -1)
  end
end

for _, oid in ipairs(choiceIds) do
  redis.call('HINCRBY', mcKey, oid, 1)
  redis.call('HINCRBY', mcKey, '_sel', 1)
end
if isCorrectArg == '1' then
  redis.call('HINCRBY', mcKey, '_cor', 1)
end
redis.call('HSET', mcaKey, pid, cjson.encode({ submissionId = submissionId, choiceIds = choiceIds, isCorrect = (isCorrectArg == '1') }))

local rec = {
  id = submissionId,
  deckId = deckId,
  sessionId = sessionId,
  slideId = slideId,
  slideType = slideTypeArg,
  participantId = pid,
  participantName = pName,
  clientSubmissionId = cid,
  submittedAt = nowMs,
  choiceIds = choiceIds
}
if supersedes then
  rec.supersedes = supersedes
end
if responseMs then
  rec.responseMs = responseMs
end
if isCorrectArg == '1' then
  rec.isCorrect = true
elseif isCorrectArg == '0' then
  rec.isCorrect = false
end
if pointsArg then
  rec.points = pointsArg
end
redis.call('HSET', subKey, submissionId, cjson.encode(rec))
redis.call('ZADD', subiKey, nowMs, submissionId)
redis.call('ZADD', suballKey, nowMs, submissionId)

local feedName = ''
if showNames then feedName = pName end
local feedItem = {
  submissionId = submissionId,
  slideId = slideId,
  participantId = pid,
  name = feedName,
  answer = table.concat(choiceLabels, ' · '),
  ts = nowMs
}
redis.call('LPUSH', feedKey, cjson.encode(feedItem))
redis.call('LTRIM', feedKey, 0, 199)
redis.call('INCR', verKey)
redis.call('ZADD', onlineKey, nowMs, pid)

local remaining = 0
if allowChange then remaining = 1 end
local resp = {
  ok = true,
  submissionId = submissionId,
  accepted = choiceLabels,
  remaining = remaining,
  choiceIds = choiceIds
}
if slideTypeArg == 'select_answer' then
  if isCorrectArg == '1' then
    resp.isCorrect = true
  elseif isCorrectArg == '0' then
    resp.isCorrect = false
  end
  if pointsArg then
    resp.points = pointsArg
  end
end

table.insert(cidCache.order, cid)
cidCache.map[cid] = resp
while #cidCache.order > 16 do
  local dropCid = table.remove(cidCache.order, 1)
  cidCache.map[dropCid] = nil
end
redis.call('SET', cidKey, cjson.encode(cidCache), 'EX', 3600)

redis.call('EXPIRE', pKey, ttl)
redis.call('EXPIRE', mcKey, ttl)
redis.call('EXPIRE', mcaKey, ttl)
redis.call('EXPIRE', subKey, ttl)
redis.call('EXPIRE', subiKey, ttl)
redis.call('EXPIRE', suballKey, ttl)
redis.call('EXPIRE', feedKey, ttl)

return cjson.encode({ replay = false, response = resp })
`;

const SUBMIT_WC_LUA = `
local pKey = KEYS[1]
local cidKey = KEYS[2]
local wcKey = KEYS[3]
local wctKey = KEYS[4]
local wcpKey = KEYS[5]
local subKey = KEYS[6]
local subiKey = KEYS[7]
local suballKey = KEYS[8]
local feedKey = KEYS[9]
local verKey = KEYS[10]
local onlineKey = KEYS[11]
local wcMetaKey = KEYS[12]

local deckId = ARGV[1]
local sessionId = ARGV[2]
local slideId = ARGV[3]
local pid = ARGV[4]
local fallbackName = ARGV[5]
local cid = ARGV[6]
local submissionId = ARGV[7]
local nowMs = tonumber(ARGV[8])
local allowMultiple = ARGV[9] == '1'
local maxAllowed = tonumber(ARGV[10])
local showNames = ARGV[11] == '1'
local words = cjson.decode(ARGV[12])
local maxParticipants = tonumber(ARGV[13])
local maxDistinctKeys = tonumber(ARGV[14])
local tooltipMax = tonumber(ARGV[15])
local ttl = tonumber(ARGV[16])
local responseMs = tonumber(ARGV[17])

local pRaw = redis.call('HGET', pKey, pid)
local pName = fallbackName
if not pRaw then
  if redis.call('HLEN', pKey) >= maxParticipants then
    return cjson.encode({ err = 'ROOM_FULL' })
  end
  local pObj = { id = pid, sessionId = sessionId, name = fallbackName, joinedAt = nowMs, lastSeenAt = nowMs }
  redis.call('HSET', pKey, pid, cjson.encode(pObj))
else
  local pObj = cjson.decode(pRaw)
  pName = pObj.name or fallbackName
  pObj.lastSeenAt = nowMs
  redis.call('HSET', pKey, pid, cjson.encode(pObj))
end

local cidRaw = redis.call('GET', cidKey)
local cidCache = { order = {}, map = {} }
if cidRaw then
  cidCache = cjson.decode(cidRaw)
  if cidCache.map and cidCache.map[cid] then
    return cjson.encode({ replay = true, response = cidCache.map[cid] })
  end
end

local ppRaw = redis.call('HGET', wcpKey, pid)
local pp = { n = 0, k = {} }
if ppRaw then
  pp = cjson.decode(ppRaw)
  if not pp.k then pp.k = {} end
end

if pp.n >= maxAllowed then
  if not allowMultiple then
    return cjson.encode({ err = 'ALREADY_ANSWERED' })
  end
  return cjson.encode({ err = 'SUBMISSION_LIMIT_REACHED' })
end

local seen = {}
for _, existingK in ipairs(pp.k) do
  seen[existingK] = true
end

local accepted = {}
local acceptedTexts = {}
local skippedTexts = {}
local acceptedIdx = {}

for idx, w in ipairs(words) do
  if seen[w.key] then
    table.insert(skippedTexts, w.text)
  else
    seen[w.key] = true
    table.insert(accepted, w)
    table.insert(acceptedTexts, w.text)
    table.insert(acceptedIdx, idx)
  end
end

if #accepted == 0 then
  return cjson.encode({ err = 'DUPLICATE_ENTRY' })
end

pp.n = pp.n + 1
for _, w in ipairs(accepted) do
  table.insert(pp.k, w.key)
end
redis.call('HSET', wcpKey, pid, cjson.encode(pp))

for j, w in ipairs(accepted) do
  redis.call('HINCRBY', wcMetaKey, 'totalEntries', 1)
  local curScore = redis.call('ZSCORE', wcKey, w.key)
  if curScore then
    redis.call('ZINCRBY', wcKey, 1, w.key)
    local wcnKey = KEYS[12 + acceptedIdx[j]]
    if wcnKey then
      redis.call('LPUSH', wcnKey, pName)
      redis.call('LTRIM', wcnKey, 0, tooltipMax - 1)
      redis.call('EXPIRE', wcnKey, ttl)
    end
  else
    local distinct = redis.call('ZCARD', wcKey)
    if distinct >= maxDistinctKeys then
      redis.call('HSET', wcMetaKey, 'overflowed', '1')
    else
      redis.call('ZINCRBY', wcKey, 1, w.key)
      redis.call('HSETNX', wctKey, w.key, w.text)
      local wcnKey = KEYS[12 + acceptedIdx[j]]
      if wcnKey then
        redis.call('LPUSH', wcnKey, pName)
        redis.call('LTRIM', wcnKey, 0, tooltipMax - 1)
        redis.call('EXPIRE', wcnKey, ttl)
      end
    end
  end
end

local rec = {
  id = submissionId,
  deckId = deckId,
  sessionId = sessionId,
  slideId = slideId,
  slideType = 'wordcloud',
  participantId = pid,
  participantName = pName,
  clientSubmissionId = cid,
  submittedAt = nowMs,
  words = accepted
}
if responseMs then
  rec.responseMs = responseMs
end
redis.call('HSET', subKey, submissionId, cjson.encode(rec))
redis.call('ZADD', subiKey, nowMs, submissionId)
redis.call('ZADD', suballKey, nowMs, submissionId)

local feedName = ''
if showNames then feedName = pName end
local feedItem = {
  submissionId = submissionId,
  slideId = slideId,
  participantId = pid,
  name = feedName,
  answer = table.concat(acceptedTexts, ', '),
  ts = nowMs
}
redis.call('LPUSH', feedKey, cjson.encode(feedItem))
redis.call('LTRIM', feedKey, 0, 199)
redis.call('INCR', verKey)
redis.call('ZADD', onlineKey, nowMs, pid)

local remaining = math.max(0, maxAllowed - pp.n)
local resp = {
  ok = true,
  submissionId = submissionId,
  accepted = acceptedTexts,
  remaining = remaining
}
if #skippedTexts > 0 then
  resp.skipped = skippedTexts
end

table.insert(cidCache.order, cid)
cidCache.map[cid] = resp
while #cidCache.order > 16 do
  local dropCid = table.remove(cidCache.order, 1)
  cidCache.map[dropCid] = nil
end
redis.call('SET', cidKey, cjson.encode(cidCache), 'EX', 3600)

redis.call('EXPIRE', pKey, ttl)
redis.call('EXPIRE', wcKey, ttl)
redis.call('EXPIRE', wctKey, ttl)
redis.call('EXPIRE', wcpKey, ttl)
redis.call('EXPIRE', wcMetaKey, ttl)
redis.call('EXPIRE', subKey, ttl)
redis.call('EXPIRE', subiKey, ttl)
redis.call('EXPIRE', suballKey, ttl)
redis.call('EXPIRE', feedKey, ttl)

return cjson.encode({ replay = false, response = resp })
`;

const DELETE_SUB_LUA = `
local subKey = KEYS[1]
local verKey = KEYS[2]
local targetKey = KEYS[3]
local auxKey1 = KEYS[4]
local auxKey2 = KEYS[5]
local wcMetaKey = KEYS[6]

local id = ARGV[1]
local raw = redis.call('HGET', subKey, id)
if not raw then
  return cjson.encode({ deleted = false })
end
local rec = cjson.decode(raw)
if rec.deleted then
  return cjson.encode({ deleted = false })
end
rec.deleted = true
redis.call('HSET', subKey, id, cjson.encode(rec))

if rec.slideType == 'multiple_choice' or rec.slideType == 'select_answer' then
  if not rec.replaced then
    local mcaRaw = redis.call('HGET', auxKey1, rec.participantId)
    if mcaRaw then
      local cur = cjson.decode(mcaRaw)
      if cur.submissionId == id and cur.choiceIds then
        for _, oid in ipairs(cur.choiceIds) do
          local nv = redis.call('HINCRBY', targetKey, oid, -1)
          if nv < 0 then redis.call('HSET', targetKey, oid, 0) end
          local ns = redis.call('HINCRBY', targetKey, '_sel', -1)
          if ns < 0 then redis.call('HSET', targetKey, '_sel', 0) end
        end
        if cur.isCorrect then
          local nc = redis.call('HINCRBY', targetKey, '_cor', -1)
          if nc < 0 then redis.call('HSET', targetKey, '_cor', 0) end
        end
        redis.call('HDEL', auxKey1, rec.participantId)
      end
    end
  end
elseif rec.slideType == 'wordcloud' then
  if rec.words then
    local curTotal = tonumber(redis.call('HGET', wcMetaKey, 'totalEntries') or '0')
    local nextTotal = math.max(0, curTotal - #rec.words)
    redis.call('HSET', wcMetaKey, 'totalEntries', tostring(nextTotal))

    local ppRaw = redis.call('HGET', auxKey1, rec.participantId)
    local pp = nil
    local removedKeys = {}
    if ppRaw then
      pp = cjson.decode(ppRaw)
      pp.n = math.max(0, (pp.n or 1) - 1)
    end
    for _, w in ipairs(rec.words) do
      removedKeys[w.key] = true
      local newScore = redis.call('ZINCRBY', targetKey, -1, w.key)
      if tonumber(newScore) <= 0 then
        redis.call('ZREM', targetKey, w.key)
        redis.call('HDEL', auxKey2, w.key)
      end
    end
    if pp then
      local nextK = {}
      if pp.k then
        for _, k in ipairs(pp.k) do
          if not removedKeys[k] then table.insert(nextK, k) end
        end
      end
      pp.k = nextK
      if pp.n == 0 and #nextK == 0 then
        redis.call('HDEL', auxKey1, rec.participantId)
      else
        redis.call('HSET', auxKey1, rec.participantId, cjson.encode(pp))
      end
    end
  end
else
  local spRaw = redis.call('HGET', auxKey1, rec.participantId)
  if spRaw then
    local sp = cjson.decode(spRaw)
    if sp.n then
      sp.n = math.max(0, sp.n - 1)
      if sp.n == 0 then
        redis.call('HDEL', auxKey1, rec.participantId)
      else
        redis.call('HSET', auxKey1, rec.participantId, cjson.encode(sp))
      end
    elseif sp.sid == id then
      redis.call('HDEL', auxKey1, rec.participantId)
    end
  end
end

redis.call('INCR', verKey)
return cjson.encode({ deleted = true, slideId = rec.slideId })
`;

const SUBMIT_GENERIC_LUA = `
local pKey = KEYS[1]
local cidKey = KEYS[2]
local spKey = KEYS[3]
local subKey = KEYS[4]
local subiKey = KEYS[5]
local suballKey = KEYS[6]
local feedKey = KEYS[7]
local verKey = KEYS[8]
local onlineKey = KEYS[9]

local deckId = ARGV[1]
local sessionId = ARGV[2]
local slideId = ARGV[3]
local slideType = ARGV[4]
local pid = ARGV[5]
local fallbackName = ARGV[6]
local cid = ARGV[7]
local submissionId = ARGV[8]
local nowMs = tonumber(ARGV[9])
local maxAllowed = tonumber(ARGV[10])
local allowReplace = ARGV[11] == '1'
local showNames = ARGV[12] == '1'
local payload = cjson.decode(ARGV[13])
local feedAnswer = ARGV[14]
local maxParticipants = tonumber(ARGV[15])
local ttl = tonumber(ARGV[16])
local responseMs = tonumber(ARGV[17])
local isCorrectArg = ARGV[18]
local pointsArg = tonumber(ARGV[19])

local pRaw = redis.call('HGET', pKey, pid)
local pName = fallbackName
if not pRaw then
  if redis.call('HLEN', pKey) >= maxParticipants then
    return cjson.encode({ err = 'ROOM_FULL' })
  end
  local pObj = { id = pid, sessionId = sessionId, name = fallbackName, joinedAt = nowMs, lastSeenAt = nowMs }
  redis.call('HSET', pKey, pid, cjson.encode(pObj))
else
  local pObj = cjson.decode(pRaw)
  pName = pObj.name or fallbackName
  pObj.lastSeenAt = nowMs
  redis.call('HSET', pKey, pid, cjson.encode(pObj))
end

local cidRaw = redis.call('GET', cidKey)
local cidCache = { order = {}, map = {} }
if cidRaw then
  cidCache = cjson.decode(cidRaw)
  if cidCache.map and cidCache.map[cid] then
    return cjson.encode({ replay = true, response = cidCache.map[cid] })
  end
end

local spRaw = redis.call('HGET', spKey, pid)
local supersedes = nil
local newCount = 1
if allowReplace then
  if spRaw then
    local sp = cjson.decode(spRaw)
    if sp.sid then
      supersedes = sp.sid
      local oldSubRaw = redis.call('HGET', subKey, supersedes)
      if oldSubRaw then
        local oldSub = cjson.decode(oldSubRaw)
        oldSub.replaced = true
        redis.call('HSET', subKey, supersedes, cjson.encode(oldSub))
      end
    end
  end
  redis.call('HSET', spKey, pid, cjson.encode({ sid = submissionId }))
else
  local curCount = 0
  if spRaw then
    local sp = cjson.decode(spRaw)
    curCount = sp.n or 0
  end
  if curCount >= maxAllowed then
    if maxAllowed == 1 then
      return cjson.encode({ err = 'ALREADY_ANSWERED' })
    end
    return cjson.encode({ err = 'SUBMISSION_LIMIT_REACHED' })
  end
  newCount = curCount + 1
  redis.call('HSET', spKey, pid, cjson.encode({ n = newCount }))
end

local rec = {
  id = submissionId,
  deckId = deckId,
  sessionId = sessionId,
  slideId = slideId,
  slideType = slideType,
  participantId = pid,
  participantName = pName,
  clientSubmissionId = cid,
  submittedAt = nowMs
}
if payload.text ~= nil then rec.text = payload.text end
if payload.pins ~= nil then rec.pins = payload.pins end
if slideType == 'qa' then
  rec.upvotes = 0
  rec.answered = false
end
if supersedes then rec.supersedes = supersedes end
if responseMs then rec.responseMs = responseMs end
if isCorrectArg == '1' then
  rec.isCorrect = true
elseif isCorrectArg == '0' then
  rec.isCorrect = false
end
if pointsArg then rec.points = pointsArg end

redis.call('HSET', subKey, submissionId, cjson.encode(rec))
redis.call('ZADD', subiKey, nowMs, submissionId)
redis.call('ZADD', suballKey, nowMs, submissionId)

local feedName = ''
if showNames then feedName = pName end
local feedItem = {
  submissionId = submissionId,
  slideId = slideId,
  participantId = pid,
  name = feedName,
  answer = feedAnswer,
  ts = nowMs
}
redis.call('LPUSH', feedKey, cjson.encode(feedItem))
redis.call('LTRIM', feedKey, 0, 199)
redis.call('INCR', verKey)
redis.call('ZADD', onlineKey, nowMs, pid)

local remaining = 0
if allowReplace then
  remaining = 1
else
  remaining = math.max(0, maxAllowed - newCount)
end

local resp = {
  ok = true,
  submissionId = submissionId,
  accepted = { feedAnswer },
  remaining = remaining
}
if payload.pins ~= nil then resp.pins = payload.pins end
if slideType == 'type_answer' or (slideType == 'pin_on_image' and isCorrectArg ~= '') then
  if isCorrectArg == '1' then
    resp.isCorrect = true
  elseif isCorrectArg == '0' then
    resp.isCorrect = false
  end
  if pointsArg then resp.points = pointsArg end
end

table.insert(cidCache.order, cid)
cidCache.map[cid] = resp
while #cidCache.order > 16 do
  local dropCid = table.remove(cidCache.order, 1)
  cidCache.map[dropCid] = nil
end
redis.call('SET', cidKey, cjson.encode(cidCache), 'EX', 3600)

redis.call('EXPIRE', pKey, ttl)
redis.call('EXPIRE', spKey, ttl)
redis.call('EXPIRE', subKey, ttl)
redis.call('EXPIRE', subiKey, ttl)
redis.call('EXPIRE', suballKey, ttl)
redis.call('EXPIRE', feedKey, ttl)

return cjson.encode({ replay = false, response = resp })
`;

const QA_UPVOTE_LUA = `
local subKey = KEYS[1]
local qaUpKey = KEYS[2]
local verKey = KEYS[3]

local id = ARGV[1]
local slideId = ARGV[2]
local pid = ARGV[3]
local ttl = tonumber(ARGV[4])

local raw = redis.call('HGET', subKey, id)
if not raw then
  return cjson.encode({ err = 'SUBMISSION_NOT_FOUND' })
end
local rec = cjson.decode(raw)
if rec.deleted or rec.slideId ~= slideId or rec.slideType ~= 'qa' then
  return cjson.encode({ err = 'SUBMISSION_NOT_FOUND' })
end

local upvoted = false
if redis.call('SISMEMBER', qaUpKey, pid) == 1 then
  redis.call('SREM', qaUpKey, pid)
  upvoted = false
else
  redis.call('SADD', qaUpKey, pid)
  upvoted = true
end

local upvotes = redis.call('SCARD', qaUpKey)
rec.upvotes = upvotes
redis.call('HSET', subKey, id, cjson.encode(rec))
redis.call('EXPIRE', qaUpKey, ttl)
redis.call('INCR', verKey)

return cjson.encode({ ok = true, submissionId = id, upvotes = upvotes, upvoted = upvoted })
`;

export class UpstashRedisStore implements DataStore {
  readonly mode = 'redis' as const;
  readonly persistent = true;

  private readonly url: string;
  private readonly token: string;
  private readonly loadedShas = new Set<string>();
  private readonly cache = new Map<string, { val: unknown; exp: number }>();

  private cacheGet<T>(key: string): T | undefined {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.exp) {
      this.cache.delete(key);
      return undefined;
    }
    return entry.val as T;
  }

  private cacheSet(key: string, val: unknown, ttlMs = 1500): void {
    if (this.cache.size >= 500) {
      this.cache.clear();
    }
    this.cache.set(key, { val, exp: Date.now() + ttlMs });
  }

  private cacheDel(key: string): void {
    this.cache.delete(key);
  }

  constructor(url: string, token: string) {
    this.url = url.replace(/\/+$/, '');
    this.token = token;
  }

  private async cmd<T = unknown>(args: (string | number)[]): Promise<T> {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
    });
    if (!res.ok) {
      throw new Error(`Upstash HTTP ${res.status}: ${await res.text()}`);
    }
    const body = (await res.json()) as UpstashResponse<T>;
    if (body.error) {
      throw new Error(`Upstash error: ${body.error}`);
    }
    return body.result as T;
  }

  private async pipeline(cmds: (string | number)[][]): Promise<unknown[]> {
    if (cmds.length === 0) return [];
    const res = await fetch(`${this.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(cmds),
    });
    if (!res.ok) {
      throw new Error(`Upstash pipeline HTTP ${res.status}: ${await res.text()}`);
    }
    const items = (await res.json()) as UpstashResponse[];
    return items.map((it) => {
      if (it.error) throw new Error(`Upstash pipeline error: ${it.error}`);
      return it.result;
    });
  }

  private async evalScript<T = unknown>(
    script: string,
    keys: string[],
    args: (string | number)[],
  ): Promise<T> {
    const sha = crypto.createHash('sha1').update(script).digest('hex');
    if (this.loadedShas.has(sha)) {
      try {
        return await this.cmd<T>(['EVALSHA', sha, keys.length, ...keys, ...args]);
      } catch (err) {
        if (!(err instanceof Error) || !err.message.includes('NOSCRIPT')) {
          throw err;
        }
        this.loadedShas.delete(sha);
      }
    }
    try {
      const result = await this.cmd<T>(['EVALSHA', sha, keys.length, ...keys, ...args]);
      this.loadedShas.add(sha);
      return result;
    } catch (err) {
      if (err instanceof Error && err.message.includes('NOSCRIPT')) {
        const result = await this.cmd<T>(['EVAL', script, keys.length, ...keys, ...args]);
        this.loadedShas.add(sha);
        return result;
      }
      throw err;
    }
  }

  private kDeck(d: DeckId): string {
    return `ml:deck:{${d}}`;
  }
  private kCode(code: RoomCode): string {
    return `ml:code:${code}`;
  }
  private kVer(d: DeckId): string {
    return `ml:ver:{${d}}`;
  }
  private kParticipants(d: DeckId, s: SessionId): string {
    return `ml:p:{${d}}:${s}`;
  }
  private kOnline(d: DeckId): string {
    return `ml:online:{${d}}`;
  }
  private kReact(d: DeckId, s: SessionId): string {
    return `ml:react:{${d}}:${s}`;
  }
  private kMc(d: DeckId, s: SessionId, slideId: SlideId): string {
    return `ml:mc:{${d}}:${s}:${slideId}`;
  }
  private kMcAns(d: DeckId, s: SessionId, slideId: SlideId): string {
    return `ml:mca:{${d}}:${s}:${slideId}`;
  }
  private kWc(d: DeckId, s: SessionId, slideId: SlideId): string {
    return `ml:wc:{${d}}:${s}:${slideId}`;
  }
  private kWcText(d: DeckId, s: SessionId, slideId: SlideId): string {
    return `ml:wct:{${d}}:${s}:${slideId}`;
  }
  private kWcPart(d: DeckId, s: SessionId, slideId: SlideId): string {
    return `ml:wcp:{${d}}:${s}:${slideId}`;
  }
  private kWcMeta(d: DeckId, s: SessionId, slideId: SlideId): string {
    return `ml:wcmeta:{${d}}:${s}:${slideId}`;
  }
  private kWcNames(d: DeckId, s: SessionId, slideId: SlideId, key: string): string {
    return `ml:wcn:{${d}}:${s}:${slideId}:${key}`;
  }
  private kSub(d: DeckId, s: SessionId): string {
    return `ml:sub:{${d}}:${s}`;
  }
  private kSubIndex(d: DeckId, s: SessionId, slideId: SlideId): string {
    return `ml:subi:{${d}}:${s}:${slideId}`;
  }
  private kSubAll(d: DeckId, s: SessionId): string {
    return `ml:suball:{${d}}:${s}`;
  }
  private kCid(d: DeckId, s: SessionId, pid: ParticipantId): string {
    return `ml:cid:{${d}}:${s}:${pid}`;
  }
  private kFeed(d: DeckId, s: SessionId): string {
    return `ml:feed:{${d}}:${s}`;
  }
  private kSlidePart(d: DeckId, s: SessionId, slideId: SlideId): string {
    return `ml:sp:{${d}}:${s}:${slideId}`;
  }
  private kQaUp(d: DeckId, s: SessionId, slideId: SlideId, subId: SubmissionId): string {
    return `ml:qaup:{${d}}:${s}:${slideId}:${subId}`;
  }
  private kLogs(d: DeckId): string {
    return `ml:logs:{${d}}`;
  }
  private kUsers(): string {
    return 'ml:users:{auth}';
  }
  private kEmailIdx(): string {
    return 'ml:email_idx:{auth}';
  }
  private kUnameIdx(): string {
    return 'ml:uname_idx:{auth}';
  }
  private kFolders(ownerId: UserId): string {
    return `ml:folders:{${ownerId}}`;
  }
  private kFolderOwner(): string {
    return 'ml:folder_owner:{auth}';
  }

  private toPublicUser(u: StoredUser): UserAccount {
    return {
      id: u.id,
      username: u.username,
      email: u.email,
      displayName: u.displayName,
      ...(u.avatarUrl !== undefined ? { avatarUrl: u.avatarUrl } : {}),
      ...(u.customAudio !== undefined ? { customAudio: u.customAudio } : {}),
      ...(u.emailVerified !== undefined ? { emailVerified: u.emailVerified } : {}),
      ...(u.language !== undefined ? { language: u.language } : {}),
      createdAt: u.createdAt,
    };
  }

  async seedIfEmpty(): Promise<void> {
    // Starter projects are created per-user on signup.
  }

  async createUser(user: StoredUser): Promise<UserAccount> {
    const email = user.email.trim().toLowerCase();
    const username = user.username.trim().toLowerCase();
    const stored: StoredUser = { ...user, email, username };
    const raw = await this.evalScript<string>(
      CREATE_USER_LUA,
      [this.kUsers(), this.kEmailIdx(), this.kUnameIdx()],
      [stored.id, email, username, JSON.stringify(stored)],
    );
    const res = JSON.parse(raw) as { ok?: boolean; err?: string };
    if (res.err === 'EMAIL_TAKEN') {
      throw new AppError('EMAIL_TAKEN', 'This email is already registered', { field: 'email' });
    }
    if (res.err === 'USERNAME_TAKEN') {
      throw new AppError('USERNAME_TAKEN', 'This username is already taken', {
        field: 'username',
      });
    }
    const pub = this.toPublicUser(stored);
    this.cacheSet(`u:${pub.id}`, pub);
    return pub;
  }

  async getUserById(id: UserId): Promise<UserAccount | null> {
    const ck = `u:${id}`;
    const hit = this.cacheGet<UserAccount | null>(ck);
    if (hit !== undefined) return hit;
    const raw = await this.cmd<string | null>(['HGET', this.kUsers(), id]);
    if (!raw) return null;
    const pub = this.toPublicUser(JSON.parse(raw) as StoredUser);
    this.cacheSet(ck, pub);
    return pub;
  }

  async getStoredUserById(id: UserId): Promise<StoredUser | null> {
    const ck = `su:${id}`;
    const hit = this.cacheGet<StoredUser | null>(ck);
    if (hit !== undefined) return hit ? { ...hit } : null;
    const raw = await this.cmd<string | null>(['HGET', this.kUsers(), id]);
    if (!raw) return null;
    const stored = JSON.parse(raw) as StoredUser;
    this.cacheSet(ck, stored);
    return { ...stored };
  }

  async updateUser(
    userId: UserId,
    patch: Partial<
      Pick<
        StoredUser,
        'displayName' | 'avatarUrl' | 'customAudio' | 'emailVerified' | 'language' | 'passwordHash' | 'tokenMinIat'
      >
    >,
  ): Promise<UserAccount | null> {
    const raw = await this.cmd<string | null>(['HGET', this.kUsers(), userId]);
    if (!raw) return null;
    const u = JSON.parse(raw) as StoredUser;
    if (patch.displayName !== undefined) u.displayName = patch.displayName;
    if (patch.avatarUrl !== undefined) u.avatarUrl = patch.avatarUrl;
    if (patch.customAudio !== undefined) u.customAudio = patch.customAudio;
    if (patch.emailVerified !== undefined) u.emailVerified = patch.emailVerified;
    if (patch.language !== undefined) u.language = patch.language;
    if (patch.passwordHash !== undefined) u.passwordHash = patch.passwordHash;
    if (patch.tokenMinIat !== undefined) u.tokenMinIat = patch.tokenMinIat;
    await this.cmd(['HSET', this.kUsers(), userId, JSON.stringify(u)]);
    this.cacheDel(`u:${userId}`);
    this.cacheDel(`su:${userId}`);
    const pub = this.toPublicUser(u);
    this.cacheSet(`u:${userId}`, pub);
    this.cacheSet(`su:${userId}`, u);
    return pub;
  }

  async updateUserEmail(userId: UserId, newEmail: string): Promise<UserAccount | null> {
    const nextEmail = newEmail.trim().toLowerCase();
    const resRaw = await this.evalScript<string>(
      UPDATE_USER_EMAIL_LUA,
      [this.kUsers(), this.kEmailIdx()],
      [userId, nextEmail],
    );
    const res = JSON.parse(resRaw) as { ok?: boolean; err?: string; user?: string };
    if (res.err === 'NOT_FOUND') return null;
    if (res.err === 'EMAIL_TAKEN') {
      throw new AppError('EMAIL_TAKEN', 'This email is already registered', { field: 'email' });
    }
    this.cacheDel(`u:${userId}`);
    this.cacheDel(`su:${userId}`);
    if (!res.user) return null;
    const updated = JSON.parse(res.user) as StoredUser;
    const pub = this.toPublicUser(updated);
    this.cacheSet(`u:${userId}`, pub);
    this.cacheSet(`su:${userId}`, updated);
    return pub;
  }

  async deleteUser(userId: UserId): Promise<boolean> {
    const raw = await this.cmd<string | null>(['HGET', this.kUsers(), userId]);
    if (!raw) return false;
    const u = JSON.parse(raw) as StoredUser;

    const decks = await this.listDecks(userId);
    for (const d of decks) {
      if (d.ownerId === userId) {
        await this.deleteDeck(d.id);
      }
    }

    const folders = await this.listFolders(userId);
    for (const f of folders) {
      await this.deleteFolder(f.id);
    }

    await this.pipeline([
      ['HDEL', this.kUsers(), userId],
      ['HDEL', this.kEmailIdx(), u.email.trim().toLowerCase()],
      ['HDEL', this.kUnameIdx(), u.username.trim().toLowerCase()],
      ['DEL', this.kFolders(userId)],
    ]);
    this.cacheDel(`u:${userId}`);
    this.cacheDel(`su:${userId}`);
    return true;
  }

  async findUserByIdentifier(identifier: string): Promise<StoredUser | null> {
    const key = identifier.trim().toLowerCase();
    if (!key) return null;
    const [byEmail, byUname] = await this.pipeline([
      ['HGET', this.kEmailIdx(), key],
      ['HGET', this.kUnameIdx(), key],
    ]);
    const uid = (byEmail as string | null) || (byUname as string | null);
    if (!uid) return null;
    const raw = await this.cmd<string | null>(['HGET', this.kUsers(), uid]);
    return raw ? (JSON.parse(raw) as StoredUser) : null;
  }

  async searchUsers(query: string, _limit = 10): Promise<UserAccount[]> {
    const q = query.trim().toLowerCase();
    if (q.length < 3) return [];
    const [byEmail, byUname] = await this.pipeline([
      ['HGET', this.kEmailIdx(), q],
      ['HGET', this.kUnameIdx(), q],
    ]);
    const uid = (byEmail as string | null) || (byUname as string | null);
    if (!uid) return [];
    const raw = await this.cmd<string | null>(['HGET', this.kUsers(), uid]);
    if (!raw) return [];
    try {
      return [this.toPublicUser(JSON.parse(raw) as StoredUser)];
    } catch {
      return [];
    }
  }

  async allRoomCodes(): Promise<Set<RoomCode>> {
    const ids = await this.cmd<string[]>(['ZREVRANGE', 'ml:decks', 0, -1]);
    if (!ids || ids.length === 0) return new Set();
    const raws = await this.pipeline(ids.map((id) => ['GET', this.kDeck(id)]));
    const codes = new Set<RoomCode>();
    for (const raw of raws) {
      if (typeof raw === 'string' && raw) {
        try {
          const d = JSON.parse(raw) as Deck;
          if (d.roomCode) codes.add(d.roomCode);
        } catch {
          // Ignore
        }
      }
    }
    return codes;
  }

  async listDecks(userId?: UserId): Promise<DeckSummary[]> {
    const ids = await this.cmd<string[]>(['ZREVRANGE', 'ml:decks', 0, -1]);
    if (!ids || ids.length === 0) return [];
    const deckRaws = await this.pipeline(ids.map((id) => ['GET', this.kDeck(id)]));
    const decks: Deck[] = [];
    for (const raw of deckRaws) {
      if (typeof raw === 'string' && raw) {
        try {
          const d = JSON.parse(raw) as Deck;
          d.ownerId = d.ownerId ?? '';
          d.ownerName = d.ownerName ?? 'Owner';
          d.collaborators = Array.isArray(d.collaborators) ? d.collaborators : [];
          if (userId) {
            const isOwner = d.ownerId === userId;
            const isCollab = d.collaborators.some((c) => c.userId === userId);
            if (!isOwner && !isCollab) continue;
          }
          decks.push(d);
        } catch {
          // Ignore malformed entry
        }
      }
    }
    if (decks.length === 0) return [];

    const countResults = await this.pipeline(
      decks.map((d) => ['ZCARD', this.kSubAll(d.id, d.activeSessionId)]),
    );

    const previewAggsList = await Promise.all(
      decks.map(async (d, idx) => {
        const count = Number(countResults[idx] ?? 0);
        const previewSlides = d.slides.slice(0, 6);
        if (count <= 0 || previewSlides.length === 0) return undefined;
        try {
          return await this.getAggregates(d.id, d.activeSessionId, previewSlides);
        } catch {
          return undefined;
        }
      }),
    );

    return decks.map((d, idx) => ({
      id: d.id,
      title: d.title,
      roomCode: d.roomCode,
      ownerId: d.ownerId,
      ownerName: d.ownerName,
      folderId: d.folderId ?? null,
      collaboratorCount: d.collaborators.length,
      myRole: !userId || d.ownerId === userId ? 'owner' : 'collaborator',
      slideCount: d.slides.length,
      isLive: d.live.isLive,
      updatedAt: d.updatedAt,
      responseCount: Number(countResults[idx] ?? 0),
      theme: d.settings?.theme ?? 'light',
      previewSlides: d.slides.slice(0, 6),
      previewAggregates: previewAggsList[idx],
    }));
  }

  async listFolders(ownerId: UserId): Promise<ProjectFolder[]> {
    const raws = await this.cmd<string[]>(['HVALS', this.kFolders(ownerId)]);
    if (!raws || raws.length === 0) return [];
    const list: ProjectFolder[] = [];
    for (const raw of raws) {
      if (typeof raw === 'string' && raw) {
        try {
          list.push(JSON.parse(raw) as ProjectFolder);
        } catch {
          // Ignore malformed folder entry
        }
      }
    }
    list.sort((a, b) => b.updatedAt - a.updatedAt);
    return list;
  }

  async getFolder(folderId: FolderId): Promise<ProjectFolder | null> {
    const ownerId = await this.cmd<string | null>(['HGET', this.kFolderOwner(), folderId]);
    if (!ownerId) return null;
    const raw = await this.cmd<string | null>(['HGET', this.kFolders(ownerId), folderId]);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as ProjectFolder;
    } catch {
      return null;
    }
  }

  async saveFolder(folder: ProjectFolder): Promise<ProjectFolder> {
    const copy = structuredClone(folder);
    await this.pipeline([
      ['HSET', this.kFolders(copy.ownerId), copy.id, JSON.stringify(copy)],
      ['HSET', this.kFolderOwner(), copy.id, copy.ownerId],
    ]);
    return structuredClone(copy);
  }

  async deleteFolder(folderId: FolderId): Promise<void> {
    const ownerId = await this.cmd<string | null>(['HGET', this.kFolderOwner(), folderId]);
    if (ownerId) {
      await this.pipeline([
        ['HDEL', this.kFolders(ownerId), folderId],
        ['HDEL', this.kFolderOwner(), folderId],
      ]);
    } else {
      await this.cmd(['HDEL', this.kFolderOwner(), folderId]);
    }
  }

  async appendProjectLog(entry: ProjectLogEntry): Promise<void> {
    const key = this.kLogs(entry.deckId);
    await this.pipeline([
      ['LPUSH', key, JSON.stringify(entry)],
      ['LTRIM', key, 0, 199],
    ]);
  }

  async getProjectLogs(deckId: DeckId, limit = 200): Promise<ProjectLogEntry[]> {
    const max = Math.max(1, Math.min(200, limit));
    const raws = await this.cmd<string[]>(['LRANGE', this.kLogs(deckId), 0, max - 1]);
    const out: ProjectLogEntry[] = [];
    for (const raw of raws) {
      try {
        out.push(JSON.parse(raw) as ProjectLogEntry);
      } catch {
        // Ignore
      }
    }
    return out;
  }

  async getDeck(id: DeckId): Promise<Deck | null> {
    const ck = `d:${id}`;
    const hit = this.cacheGet<Deck>(ck);
    if (hit !== undefined) return structuredClone(hit);
    const raw = await this.cmd<string | null>(['GET', this.kDeck(id)]);
    if (!raw) return null;
    const deck = JSON.parse(raw) as Deck;
    this.cacheSet(ck, deck, 200);
    return structuredClone(deck);
  }

  async getDeckIdByCode(code: RoomCode): Promise<DeckId | null> {
    const ck = `c:${code}`;
    const hit = this.cacheGet<DeckId>(ck);
    if (hit !== undefined) return hit;
    const id = await this.cmd<string | null>(['GET', this.kCode(code)]);
    if (!id) return null;
    this.cacheSet(ck, id, 15_000);
    return id;
  }

  async saveDeck(deck: Deck, expectedVersion?: number): Promise<Deck> {
    const json = JSON.stringify(deck);
    const resRaw = await this.evalScript<string>(
      SAVE_DECK_LUA,
      [this.kDeck(deck.id), this.kVer(deck.id)],
      [expectedVersion !== undefined ? String(expectedVersion) : '', json],
    );
    const res = JSON.parse(resRaw) as {
      ok?: boolean;
      err?: string;
      current?: string;
      oldCode?: string;
    };
    if (res.err === 'DECK_NOT_FOUND') {
      throw new AppError('DECK_NOT_FOUND', 'Deck not found');
    }
    if (res.err === 'VERSION_CONFLICT') {
      throw new AppError('VERSION_CONFLICT', 'Deck was modified elsewhere', {
        details: res.current ? JSON.parse(res.current) : undefined,
      });
    }

    const pipe: (string | number)[][] = [
      ['ZADD', 'ml:decks', deck.updatedAt, deck.id],
      ['SET', this.kCode(deck.roomCode), deck.id],
    ];
    if (res.oldCode && res.oldCode !== deck.roomCode) {
      pipe.push(['DEL', this.kCode(res.oldCode)]);
      this.cacheDel(`c:${res.oldCode}`);
    }
    await this.pipeline(pipe);
    this.cacheDel(`d:${deck.id}`);
    this.cacheSet(`d:${deck.id}`, structuredClone(deck), 200);
    this.cacheSet(`c:${deck.roomCode}`, deck.id, 15_000);
    return structuredClone(deck);
  }

  async deleteDeck(id: DeckId): Promise<void> {
    const deck = await this.getDeck(id);
    if (!deck) return;
    const cmds: (string | number)[][] = [
      ['ZREM', 'ml:decks', id],
      ['DEL', this.kDeck(id)],
      ['DEL', this.kCode(deck.roomCode)],
      ['DEL', this.kVer(id)],
      ['DEL', this.kOnline(id)],
      ['DEL', this.kLogs(id)],
    ];
    await this.pipeline(cmds);
    this.cacheDel(`d:${id}`);
    this.cacheDel(`c:${deck.roomCode}`);
  }

  async bumpVersion(deckId: DeckId): Promise<number> {
    return this.cmd<number>(['INCR', this.kVer(deckId)]);
  }

  async getVersion(deckId: DeckId): Promise<number> {
    const v = await this.cmd<string | null>(['GET', this.kVer(deckId)]);
    return v ? Number(v) : 0;
  }

  async addParticipant(deckId: DeckId, sessionId: SessionId, p: Participant): Promise<void> {
    const pKey = this.kParticipants(deckId, sessionId);
    const [existing, count] = await this.pipeline([
      ['HGET', pKey, p.id],
      ['HLEN', pKey],
    ]);
    if (!existing && Number(count ?? 0) >= LIMITS.maxParticipantsPerSession) {
      throw new AppError('ROOM_FULL', 'Room has reached participant capacity', {
        retryAfterS: 10,
      });
    }
    await this.pipeline([
      ['HSET', pKey, p.id, JSON.stringify(p)],
      ['EXPIRE', pKey, TTL_30D],
      ['ZADD', this.kOnline(deckId), Date.now(), p.id],
    ]);
  }

  async renameParticipant(
    deckId: DeckId,
    sessionId: SessionId,
    pid: ParticipantId,
    name: string,
  ): Promise<void> {
    const pKey = this.kParticipants(deckId, sessionId);
    const raw = await this.cmd<string | null>(['HGET', pKey, pid]);
    const now = Date.now();
    const obj: Participant = raw
      ? { ...(JSON.parse(raw) as Participant), name, lastSeenAt: now }
      : { id: pid, sessionId, name, joinedAt: now, lastSeenAt: now };
    await this.pipeline([
      ['HSET', pKey, pid, JSON.stringify(obj)],
      ['EXPIRE', pKey, TTL_30D],
    ]);
  }

  async getParticipant(
    deckId: DeckId,
    sessionId: SessionId,
    pid: ParticipantId,
  ): Promise<Participant | null> {
    const raw = await this.cmd<string | null>([
      'HGET',
      this.kParticipants(deckId, sessionId),
      pid,
    ]);
    return raw ? (JSON.parse(raw) as Participant) : null;
  }

  async listParticipants(deckId: DeckId, sessionId: SessionId): Promise<Participant[]> {
    const kv = await this.cmd<string[]>(['HGETALL', this.kParticipants(deckId, sessionId)]);
    const out: Participant[] = [];
    for (let i = 1; i < kv.length; i += 2) {
      const raw = kv[i];
      if (!raw) continue;
      try {
        out.push(JSON.parse(raw) as Participant);
      } catch {
        // Ignore
      }
    }
    return out;
  }

  async getMySlideStatus(
    deckId: DeckId,
    sessionId: SessionId,
    slide: Slide,
    pid: ParticipantId,
  ): Promise<MySlideStatus> {
    if (slide.type === 'multiple_choice' || slide.type === 'select_answer') {
      const raw = await this.cmd<string | null>([
        'HGET',
        this.kMcAns(deckId, sessionId, slide.id),
        pid,
      ]);
      if (!raw) return { submitted: 0, remaining: 1 };
      const parsed = JSON.parse(raw) as { choiceIds?: OptionId[] };
      return {
        submitted: 1,
        remaining:
          slide.type === 'multiple_choice' && slide.settings.allowChangeAnswer ? 1 : 0,
        choiceIds: parsed.choiceIds ?? [],
      };
    }

    if (slide.type === 'wordcloud') {
      const raw = await this.cmd<string | null>([
        'HGET',
        this.kWcPart(deckId, sessionId, slide.id),
        pid,
      ]);
      const maxAllowed = slide.settings.allowMultipleSubmissions
        ? slide.settings.maxSubmissionsPerParticipant
        : 1;
      if (!raw) return { submitted: 0, remaining: maxAllowed };
      const parsed = JSON.parse(raw) as { n?: number };
      const submitted = parsed.n ?? 0;
      return {
        submitted,
        remaining: Math.max(0, maxAllowed - submitted),
      };
    }

    const raw = await this.cmd<string | null>([
      'HGET',
      this.kSlidePart(deckId, sessionId, slide.id),
      pid,
    ]);
    if (slide.type === 'pin_on_image') {
      const has = Boolean(raw);
      return {
        submitted: has ? 1 : 0,
        remaining: slide.settings.allowChangeAnswer || !has ? 1 : 0,
      };
    }
    if (slide.type === 'leaderboard') {
      return { submitted: 0, remaining: 0 };
    }
    const maxAllowed =
      slide.type === 'open_ended'
        ? slide.settings.allowMultipleSubmissions
          ? slide.settings.maxSubmissionsPerParticipant
          : 1
        : slide.type === 'qa'
          ? slide.settings.allowMultipleQuestions
            ? slide.settings.maxQuestionsPerParticipant
            : 1
          : 1;
    if (!raw) return { submitted: 0, remaining: maxAllowed };
    const parsed = JSON.parse(raw) as { n?: number };
    const submitted = parsed.n ?? 0;
    return {
      submitted,
      remaining: Math.max(0, maxAllowed - submitted),
    };
  }

  async submit(input: SubmitCommand): Promise<SubmitOutcome> {
    const now = input.submittedAt ?? Date.now();
    const submissionId = crypto.randomUUID();
    const score = computeSubmissionScore({
      slide: input.slide,
      submittedAt: now,
      slideActivatedAt: input.slideActivatedAt,
      explicitResponseMs: input.responseMs,
      choiceIds: input.choiceIds,
      text: input.text,
      pins: input.pins,
    });

    if (input.slide.type === 'multiple_choice' || input.slide.type === 'select_answer') {
      const choiceIds = input.choiceIds ?? [];
      const labelMap = new Map(input.slide.options.map((o) => [o.id, o.label]));
      const choiceLabels = choiceIds.map((id) => labelMap.get(id) ?? id);
      const allowChange =
        input.slide.type === 'multiple_choice' && input.slide.settings.allowChangeAnswer;

      const raw = await this.evalScript<string>(
        SUBMIT_MC_LUA,
        [
          this.kParticipants(input.deckId, input.sessionId),
          this.kCid(input.deckId, input.sessionId, input.participantId),
          this.kMc(input.deckId, input.sessionId, input.slide.id),
          this.kMcAns(input.deckId, input.sessionId, input.slide.id),
          this.kSub(input.deckId, input.sessionId),
          this.kSubIndex(input.deckId, input.sessionId, input.slide.id),
          this.kSubAll(input.deckId, input.sessionId),
          this.kFeed(input.deckId, input.sessionId),
          this.kVer(input.deckId),
          this.kOnline(input.deckId),
        ],
        [
          input.deckId,
          input.sessionId,
          input.slide.id,
          input.participantId,
          input.participantName,
          input.clientSubmissionId,
          submissionId,
          now,
          allowChange ? '1' : '0',
          input.showNamesInFeed ? '1' : '0',
          JSON.stringify(choiceIds),
          JSON.stringify(choiceLabels),
          LIMITS.maxParticipantsPerSession,
          TTL_30D,
          score.responseMs !== undefined ? String(score.responseMs) : '',
          score.isCorrect === undefined ? '' : score.isCorrect ? '1' : '0',
          score.points !== undefined ? String(score.points) : '',
          input.slide.type,
        ],
      );

      const parsed = JSON.parse(raw) as {
        err?: string;
        replay?: boolean;
        response?: SubmitResponse;
      };
      if (parsed.err === 'ROOM_FULL') {
        throw new AppError('ROOM_FULL', 'Room has reached participant capacity', {
          retryAfterS: 10,
        });
      }
      if (parsed.err === 'ALREADY_ANSWERED') {
        throw new AppError('ALREADY_ANSWERED', 'You have already answered this question');
      }
      if (!parsed.response) {
        throw new AppError('INTERNAL', 'Unexpected submit response');
      }
      return {
        idempotentReplay: Boolean(parsed.replay),
        response: parsed.response,
      };
    }

    if (
      input.slide.type === 'open_ended' ||
      input.slide.type === 'qa' ||
      input.slide.type === 'type_answer' ||
      input.slide.type === 'pin_on_image'
    ) {
      const isPin = input.slide.type === 'pin_on_image';
      const pins = isPin ? input.pins ?? [] : undefined;
      const text = !isPin ? input.text ?? '' : undefined;
      const feedAnswer = isPin
        ? (pins ?? []).map((p) => `(${p.x.toFixed(0)}%, ${p.y.toFixed(0)}%)`).join(', ')
        : text ?? '';
      const allowReplace =
        input.slide.type === 'pin_on_image' && input.slide.settings.allowChangeAnswer;
      const maxAllowed =
        input.slide.type === 'open_ended'
          ? input.slide.settings.allowMultipleSubmissions
            ? input.slide.settings.maxSubmissionsPerParticipant
            : 1
          : input.slide.type === 'qa'
            ? input.slide.settings.allowMultipleQuestions
              ? input.slide.settings.maxQuestionsPerParticipant
              : 1
            : 1;

      const raw = await this.evalScript<string>(
        SUBMIT_GENERIC_LUA,
        [
          this.kParticipants(input.deckId, input.sessionId),
          this.kCid(input.deckId, input.sessionId, input.participantId),
          this.kSlidePart(input.deckId, input.sessionId, input.slide.id),
          this.kSub(input.deckId, input.sessionId),
          this.kSubIndex(input.deckId, input.sessionId, input.slide.id),
          this.kSubAll(input.deckId, input.sessionId),
          this.kFeed(input.deckId, input.sessionId),
          this.kVer(input.deckId),
          this.kOnline(input.deckId),
        ],
        [
          input.deckId,
          input.sessionId,
          input.slide.id,
          input.slide.type,
          input.participantId,
          input.participantName,
          input.clientSubmissionId,
          submissionId,
          now,
          maxAllowed,
          allowReplace ? '1' : '0',
          input.showNamesInFeed ? '1' : '0',
          JSON.stringify(isPin ? { pins } : { text }),
          feedAnswer,
          LIMITS.maxParticipantsPerSession,
          TTL_30D,
          score.responseMs !== undefined ? String(score.responseMs) : '',
          score.isCorrect === undefined ? '' : score.isCorrect ? '1' : '0',
          score.points !== undefined ? String(score.points) : '',
        ],
      );

      const parsed = JSON.parse(raw) as {
        err?: string;
        replay?: boolean;
        response?: SubmitResponse;
      };
      if (parsed.err === 'ROOM_FULL') {
        throw new AppError('ROOM_FULL', 'Room has reached participant capacity', {
          retryAfterS: 10,
        });
      }
      if (parsed.err === 'ALREADY_ANSWERED') {
        throw new AppError('ALREADY_ANSWERED', 'You have already submitted an answer');
      }
      if (parsed.err === 'SUBMISSION_LIMIT_REACHED') {
        throw new AppError(
          'SUBMISSION_LIMIT_REACHED',
          'Submission limit reached for this question',
        );
      }
      if (!parsed.response) {
        throw new AppError('INTERNAL', 'Unexpected submit response');
      }
      return {
        idempotentReplay: Boolean(parsed.replay),
        response: parsed.response,
      };
    }

    if (input.slide.type === 'leaderboard') {
      throw new AppError('VOTING_LOCKED', 'Leaderboard slide does not accept submissions');
    }

    const words = input.words ?? [];
    const maxAllowed = input.slide.settings.allowMultipleSubmissions
      ? input.slide.settings.maxSubmissionsPerParticipant
      : 1;
    const wcnKeys = words.map((w) =>
      this.kWcNames(input.deckId, input.sessionId, input.slide.id, w.key),
    );

    const raw = await this.evalScript<string>(
      SUBMIT_WC_LUA,
      [
        this.kParticipants(input.deckId, input.sessionId),
        this.kCid(input.deckId, input.sessionId, input.participantId),
        this.kWc(input.deckId, input.sessionId, input.slide.id),
        this.kWcText(input.deckId, input.sessionId, input.slide.id),
        this.kWcPart(input.deckId, input.sessionId, input.slide.id),
        this.kSub(input.deckId, input.sessionId),
        this.kSubIndex(input.deckId, input.sessionId, input.slide.id),
        this.kSubAll(input.deckId, input.sessionId),
        this.kFeed(input.deckId, input.sessionId),
        this.kVer(input.deckId),
        this.kOnline(input.deckId),
        this.kWcMeta(input.deckId, input.sessionId, input.slide.id),
        ...wcnKeys,
      ],
      [
        input.deckId,
        input.sessionId,
        input.slide.id,
        input.participantId,
        input.participantName,
        input.clientSubmissionId,
        submissionId,
        now,
        input.slide.settings.allowMultipleSubmissions ? '1' : '0',
        maxAllowed,
        input.showNamesInFeed ? '1' : '0',
        JSON.stringify(words),
        LIMITS.maxParticipantsPerSession,
        LIMITS.wcMaxDistinctKeys,
        LIMITS.wcTooltipNamesMax,
        TTL_30D,
        score.responseMs !== undefined ? String(score.responseMs) : '',
      ],
    );

    const parsed = JSON.parse(raw) as {
      err?: string;
      replay?: boolean;
      response?: SubmitResponse;
    };
    if (parsed.err === 'ROOM_FULL') {
      throw new AppError('ROOM_FULL', 'Room has reached participant capacity', {
        retryAfterS: 10,
      });
    }
    if (parsed.err === 'ALREADY_ANSWERED') {
      throw new AppError('ALREADY_ANSWERED', 'You have already submitted an answer');
    }
    if (parsed.err === 'SUBMISSION_LIMIT_REACHED') {
      throw new AppError(
        'SUBMISSION_LIMIT_REACHED',
        'Submission limit reached for this question',
      );
    }
    if (parsed.err === 'DUPLICATE_ENTRY') {
      throw new AppError('DUPLICATE_ENTRY', 'You have already submitted that word');
    }
    if (!parsed.response) {
      throw new AppError('INTERNAL', 'Unexpected submit response');
    }
    return {
      idempotentReplay: Boolean(parsed.replay),
      response: parsed.response,
    };
  }

  async deleteSubmission(
    deckId: DeckId,
    sessionId: SessionId,
    id: SubmissionId,
    slidesById?: Map<SlideId, Slide>,
  ): Promise<{ deleted: boolean; aggregate: SlideAggregate | null }> {
    const subKey = this.kSub(deckId, sessionId);
    const rawRec = await this.cmd<string | null>(['HGET', subKey, id]);
    if (!rawRec) return { deleted: false, aggregate: null };
    const rec = JSON.parse(rawRec) as SubmissionRecord;
    if (rec.deleted) return { deleted: false, aggregate: null };

    const keys =
      rec.slideType === 'multiple_choice' || rec.slideType === 'select_answer'
        ? [
            subKey,
            this.kVer(deckId),
            this.kMc(deckId, sessionId, rec.slideId),
            this.kMcAns(deckId, sessionId, rec.slideId),
            this.kMcAns(deckId, sessionId, rec.slideId),
            this.kMcAns(deckId, sessionId, rec.slideId),
          ]
        : rec.slideType === 'wordcloud'
          ? [
              subKey,
              this.kVer(deckId),
              this.kWc(deckId, sessionId, rec.slideId),
              this.kWcPart(deckId, sessionId, rec.slideId),
              this.kWcText(deckId, sessionId, rec.slideId),
              this.kWcMeta(deckId, sessionId, rec.slideId),
            ]
          : [
              subKey,
              this.kVer(deckId),
              this.kSlidePart(deckId, sessionId, rec.slideId),
              this.kSlidePart(deckId, sessionId, rec.slideId),
              this.kSlidePart(deckId, sessionId, rec.slideId),
              this.kSlidePart(deckId, sessionId, rec.slideId),
            ];

    const resRaw = await this.evalScript<string>(DELETE_SUB_LUA, keys, [id]);
    const res = JSON.parse(resRaw) as { deleted?: boolean; slideId?: string };
    if (!res.deleted) return { deleted: false, aggregate: null };

    // Remove from feed list best-effort
    const feedItems = await this.cmd<string[]>([
      'LRANGE',
      this.kFeed(deckId, sessionId),
      0,
      199,
    ]);
    for (const itemRaw of feedItems) {
      try {
        const parsed = JSON.parse(itemRaw) as FeedItem;
        if (parsed.submissionId === id) {
          await this.cmd(['LREM', this.kFeed(deckId, sessionId), 1, itemRaw]);
          break;
        }
      } catch {
        // Ignore
      }
    }

    const slide = slidesById?.get(rec.slideId);
    if (!slide) return { deleted: true, aggregate: null };
    const aggs = await this.getAggregates(deckId, sessionId, [slide]);
    return { deleted: true, aggregate: aggs[slide.id] ?? null };
  }

  async resetSlide(
    deckId: DeckId,
    sessionId: SessionId,
    slide: Slide,
  ): Promise<SlideAggregate> {
    const cmds: (string | number)[][] = [
      ['DEL', this.kMc(deckId, sessionId, slide.id)],
      ['DEL', this.kMcAns(deckId, sessionId, slide.id)],
      ['DEL', this.kWc(deckId, sessionId, slide.id)],
      ['DEL', this.kWcText(deckId, sessionId, slide.id)],
      ['DEL', this.kWcPart(deckId, sessionId, slide.id)],
      ['DEL', this.kWcMeta(deckId, sessionId, slide.id)],
      ['DEL', this.kSlidePart(deckId, sessionId, slide.id)],
      ['DEL', this.kSubIndex(deckId, sessionId, slide.id)],
      ['INCR', this.kVer(deckId)],
    ];
    await this.pipeline(cmds);
    const aggs = await this.getAggregates(deckId, sessionId, [slide]);
    return aggs[slide.id]!;
  }

  async toggleQaUpvote(
    deckId: DeckId,
    sessionId: SessionId,
    slideId: SlideId,
    submissionId: SubmissionId,
    participantId: ParticipantId,
  ): Promise<QaUpvoteResponse> {
    const raw = await this.evalScript<string>(
      QA_UPVOTE_LUA,
      [
        this.kSub(deckId, sessionId),
        this.kQaUp(deckId, sessionId, slideId, submissionId),
        this.kVer(deckId),
      ],
      [submissionId, slideId, participantId, TTL_30D],
    );
    const parsed = JSON.parse(raw) as QaUpvoteResponse & { err?: string };
    if (parsed.err === 'SUBMISSION_NOT_FOUND') {
      throw new AppError('SUBMISSION_NOT_FOUND', 'Question not found');
    }
    return {
      ok: true,
      submissionId: parsed.submissionId,
      upvotes: parsed.upvotes,
      upvoted: parsed.upvoted,
    };
  }

  async setQaAnswered(
    deckId: DeckId,
    sessionId: SessionId,
    slide: QaSlide,
    submissionId: SubmissionId,
    answered: boolean,
  ): Promise<QaAggregate> {
    const subKey = this.kSub(deckId, sessionId);
    const raw = await this.cmd<string | null>(['HGET', subKey, submissionId]);
    if (!raw) throw new AppError('SUBMISSION_NOT_FOUND', 'Question not found');
    const rec = JSON.parse(raw) as SubmissionRecord;
    if (rec.deleted || rec.slideId !== slide.id || rec.slideType !== 'qa') {
      throw new AppError('SUBMISSION_NOT_FOUND', 'Question not found');
    }
    rec.answered = answered;
    await this.pipeline([
      ['HSET', subKey, submissionId, JSON.stringify(rec)],
      ['INCR', this.kVer(deckId)],
    ]);
    const aggs = await this.getAggregates(deckId, sessionId, [slide]);
    return aggs[slide.id] as QaAggregate;
  }

  async approveTypeAnswer(
    deckId: DeckId,
    sessionId: SessionId,
    slide: TypeAnswerSlide,
    answerText: string,
  ): Promise<TypeAnswerAggregate> {
    const subKey = this.kSub(deckId, sessionId);
    const ids = await this.cmd<string[]>([
      'ZREVRANGE',
      this.kSubIndex(deckId, sessionId, slide.id),
      0,
      1999,
    ]);
    const augmentedSlide: TypeAnswerSlide = {
      ...slide,
      settings: {
        ...slide.settings,
        acceptedAnswers: slide.settings.acceptedAnswers.includes(answerText)
          ? slide.settings.acceptedAnswers
          : [...slide.settings.acceptedAnswers, answerText],
      },
    };
    if (ids.length > 0) {
      const raws = await this.cmd<Array<string | null>>(['HMGET', subKey, ...ids]);
      const updates: (string | number)[][] = [];
      for (const raw of raws) {
        if (!raw) continue;
        const rec = JSON.parse(raw) as SubmissionRecord;
        if (rec.deleted || rec.slideId !== slide.id || rec.slideType !== 'type_answer') continue;
        if (!rec.isCorrect && rec.text && isTypeAnswerMatch(augmentedSlide, rec.text)) {
          rec.isCorrect = true;
          rec.points = computeQuizPoints({
            isCorrect: true,
            fasterGetsMorePoints: augmentedSlide.settings.fasterGetsMorePoints,
            timerSeconds: augmentedSlide.settings.timerSeconds,
            responseMs: rec.responseMs,
          });
          updates.push(['HSET', subKey, rec.id, JSON.stringify(rec)]);
        }
      }
      updates.push(['INCR', this.kVer(deckId)]);
      await this.pipeline(updates);
    } else {
      await this.bumpVersion(deckId);
    }
    const aggs = await this.getAggregates(deckId, sessionId, [augmentedSlide]);
    return aggs[slide.id] as TypeAnswerAggregate;
  }

  async getAggregates(
    deckId: DeckId,
    sessionId: SessionId,
    slides: Slide[],
  ): Promise<Record<SlideId, SlideAggregate>> {
    if (slides.length === 0) return {};
    const nonLbSlides = slides.filter((s) => s.type !== 'leaderboard');
    const lbSlides = slides.filter((s) => s.type === 'leaderboard');
    const out: Record<SlideId, SlideAggregate> = {};

    if (nonLbSlides.length > 0) {
      const cmds: (string | number)[][] = [];
      const meta: Array<{
        slide: Slide;
        kind: 'mc' | 'wc' | 'records';
        startIdx: number;
      }> = [];

      for (const slide of nonLbSlides) {
        const startIdx = cmds.length;
        if (slide.type === 'multiple_choice' || slide.type === 'select_answer') {
          cmds.push(['HGETALL', this.kMc(deckId, sessionId, slide.id)]);
          cmds.push(['HLEN', this.kMcAns(deckId, sessionId, slide.id)]);
          meta.push({ slide, kind: 'mc', startIdx });
        } else if (slide.type === 'wordcloud') {
          cmds.push([
            'ZREVRANGE',
            this.kWc(deckId, sessionId, slide.id),
            0,
            LIMITS.wcTopN - 1,
            'WITHSCORES',
          ]);
          cmds.push(['ZCARD', this.kWc(deckId, sessionId, slide.id)]);
          cmds.push(['HLEN', this.kWcPart(deckId, sessionId, slide.id)]);
          cmds.push(['HGETALL', this.kWcMeta(deckId, sessionId, slide.id)]);
          meta.push({ slide, kind: 'wc', startIdx });
        } else {
          cmds.push(['ZREVRANGE', this.kSubIndex(deckId, sessionId, slide.id), 0, 1999]);
          meta.push({ slide, kind: 'records', startIdx });
        }
      }

      const results = await this.pipeline(cmds);
      const now = Date.now();

      const wcTextRequests: Array<{ slideId: SlideId; keys: string[]; resultIdx: number }> = [];
      const wcTextCmds: (string | number)[][] = [];
      const recRequests: Array<{ slide: Slide; resultIdx: number }> = [];
      const recCmds: (string | number)[][] = [];

      for (const m of meta) {
        if (m.kind === 'mc') {
          const rawArr = (results[m.startIdx] as string[] | null) ?? [];
          const respondents = Number(results[m.startIdx + 1] ?? 0);
          const counts: Record<OptionId, number> = {};
          const slide = m.slide;
          if (slide.type === 'multiple_choice' || slide.type === 'select_answer') {
            for (const opt of slide.options) counts[opt.id] = 0;
          }
          let totalSelections = 0;
          let correctCount = 0;
          for (let i = 0; i < rawArr.length; i += 2) {
            const field = rawArr[i]!;
            const val = Number(rawArr[i + 1] ?? 0);
            if (field === '_sel') {
              totalSelections = val;
            } else if (field === '_cor') {
              correctCount = val;
            } else if (val > 0 || counts[field] !== undefined) {
              counts[field] = val;
            }
          }
          if (slide.type === 'select_answer') {
            out[slide.id] = {
              type: 'select_answer',
              slideId: slide.id,
              counts,
              totalSelections,
              correctCount,
              respondents,
              updatedAt: now,
            };
          } else {
            const agg: MultipleChoiceAggregate = {
              type: 'multiple_choice',
              slideId: slide.id,
              counts,
              totalSelections,
              respondents,
              updatedAt: now,
            };
            out[slide.id] = agg;
          }
        } else if (m.kind === 'wc') {
          const zsetArr = (results[m.startIdx] as string[] | null) ?? [];
          const distinctWords = Number(results[m.startIdx + 1] ?? 0);
          const respondents = Number(results[m.startIdx + 2] ?? 0);
          const metaArr = (results[m.startIdx + 3] as string[] | null) ?? [];

          let totalEntries = 0;
          let overflowed = false;
          for (let i = 0; i < metaArr.length; i += 2) {
            if (metaArr[i] === 'totalEntries') totalEntries = Number(metaArr[i + 1] ?? 0);
            if (metaArr[i] === 'overflowed') overflowed = metaArr[i + 1] === '1';
          }

          const keys: string[] = [];
          const scores = new Map<string, number>();
          for (let i = 0; i < zsetArr.length; i += 2) {
            const k = zsetArr[i]!;
            const c = Number(zsetArr[i + 1] ?? 0);
            keys.push(k);
            scores.set(k, c);
          }

          const agg: WordCloudAggregate = {
            type: 'wordcloud',
            slideId: m.slide.id,
            top: keys.map((k) => ({ key: k, text: k, count: scores.get(k) ?? 0 })),
            totalEntries,
            distinctWords,
            respondents,
            overflowed,
            updatedAt: now,
          };
          out[m.slide.id] = agg;

          if (keys.length > 0) {
            wcTextRequests.push({
              slideId: m.slide.id,
              keys,
              resultIdx: wcTextCmds.length,
            });
            wcTextCmds.push(['HMGET', this.kWcText(deckId, sessionId, m.slide.id), ...keys]);
          }
        } else {
          const ids = (results[m.startIdx] as string[] | null) ?? [];
          if (ids.length > 0) {
            recRequests.push({ slide: m.slide, resultIdx: recCmds.length });
            recCmds.push(['HMGET', this.kSub(deckId, sessionId), ...ids]);
          } else {
            if (m.slide.type === 'open_ended') {
              out[m.slide.id] = buildOpenEndedAggregate(m.slide.id, []);
            } else if (m.slide.type === 'qa') {
              out[m.slide.id] = buildQaAggregate(m.slide.id, []);
            } else if (m.slide.type === 'pin_on_image') {
              out[m.slide.id] = buildPinOnImageAggregate(m.slide, []);
            } else if (m.slide.type === 'type_answer') {
              out[m.slide.id] = buildTypeAnswerAggregate(m.slide, []);
            }
          }
        }
      }

      if (wcTextCmds.length > 0 || recCmds.length > 0) {
        const combined = await this.pipeline([...wcTextCmds, ...recCmds]);
        for (const req of wcTextRequests) {
          const agg = out[req.slideId] as WordCloudAggregate;
          const texts = (combined[req.resultIdx] as Array<string | null> | null) ?? [];
          agg.top = agg.top.map((item, idx) => ({
            ...item,
            text: texts[idx] || item.text,
          }));
        }
        for (const req of recRequests) {
          const raws =
            (combined[wcTextCmds.length + req.resultIdx] as Array<string | null> | null) ?? [];
          const records: SubmissionRecord[] = [];
          for (const r of raws) {
            if (!r) continue;
            try {
              records.push(JSON.parse(r) as SubmissionRecord);
            } catch {
              // Ignore
            }
          }
          if (req.slide.type === 'open_ended') {
            out[req.slide.id] = buildOpenEndedAggregate(req.slide.id, records);
          } else if (req.slide.type === 'qa') {
            out[req.slide.id] = buildQaAggregate(req.slide.id, records);
          } else if (req.slide.type === 'pin_on_image') {
            out[req.slide.id] = buildPinOnImageAggregate(req.slide, records);
          } else if (req.slide.type === 'type_answer') {
            out[req.slide.id] = buildTypeAnswerAggregate(req.slide, records);
          }
        }
      }
    }

    if (lbSlides.length > 0) {
      const deck = await this.getDeck(deckId);
      if (deck) {
        const [participants, submissions, fullAggs] = await Promise.all([
          this.listParticipants(deckId, sessionId),
          this.getAllSubmissions(deckId, sessionId),
          this.getAggregates(
            deckId,
            sessionId,
            deck.slides.filter((s) => s.type !== 'leaderboard'),
          ),
        ]);
        const summary = buildDeckResultsSummary({
          deck,
          sessionId,
          participants,
          submissions,
          aggregates: fullAggs,
        });
        for (const ls of lbSlides) {
          out[ls.id] = buildLeaderboardAggregate(ls.id, summary);
        }
      }
    }

    return out;
  }

  async getFeed(deckId: DeckId, sessionId: SessionId, limit: number): Promise<FeedItem[]> {
    const [deck, rawItems] = await Promise.all([
      this.getDeck(deckId),
      this.cmd<string[]>(['LRANGE', this.kFeed(deckId, sessionId), 0, Math.max(0, limit - 1)]),
    ]);
    const showNames = deck?.settings.showNamesInFeed ?? true;
    const out: FeedItem[] = [];
    for (const raw of rawItems) {
      try {
        const item = JSON.parse(raw) as FeedItem;
        out.push({ ...item, name: showNames ? item.name : '' });
      } catch {
        // Ignore
      }
    }
    return out;
  }

  async listSubmissions(
    q: SubmissionQuery,
  ): Promise<{ items: SubmissionRecord[]; nextCursor: string | null; total: number }> {
    const indexKey = q.slideId
      ? this.kSubIndex(q.deckId, q.sessionId, q.slideId)
      : this.kSubAll(q.deckId, q.sessionId);

    const ids = await this.cmd<string[]>(['ZREVRANGE', indexKey, 0, 1999]);
    if (!ids || ids.length === 0) return { items: [], nextCursor: null, total: 0 };

    const rawRecords = await this.cmd<Array<string | null>>([
      'HMGET',
      this.kSub(q.deckId, q.sessionId),
      ...ids,
    ]);

    const deck = q.slidesById ? null : await this.getDeck(q.deckId);
    const slidesById =
      q.slidesById ?? new Map((deck?.slides ?? []).map((s) => [s.id, s]));

    const searchRaw = q.q?.trim() ?? '';
    const searchNorm = searchRaw ? wordKey(searchRaw.normalize('NFC')) : '';
    const searchLower = searchRaw.toLowerCase();

    const matched: SubmissionRecord[] = [];
    for (const raw of rawRecords) {
      if (!raw) continue;
      const rec = JSON.parse(raw) as SubmissionRecord;
      if (rec.deleted) continue;
      if (q.slideId && rec.slideId !== q.slideId) continue;

      if (searchRaw) {
        const nameMatch =
          rec.participantName.toLowerCase().includes(searchLower) ||
          wordKey(rec.participantName).includes(searchNorm);
        let ansMatch = false;
        if (rec.slideType === 'wordcloud') {
          ansMatch = (rec.words ?? []).some(
            (w) => w.text.toLowerCase().includes(searchLower) || w.key.includes(searchNorm),
          );
        } else if (
          rec.slideType === 'open_ended' ||
          rec.slideType === 'qa' ||
          rec.slideType === 'type_answer'
        ) {
          ansMatch =
            (rec.text ?? '').toLowerCase().includes(searchLower) ||
            wordKey(rec.text ?? '').includes(searchNorm);
        } else {
          const slide = slidesById.get(rec.slideId);
          const optMap =
            slide?.type === 'multiple_choice' || slide?.type === 'select_answer'
              ? new Map(slide.options.map((o) => [o.id, o.label]))
              : new Map<string, string>();
          ansMatch = (rec.choiceIds ?? []).some((cid) =>
            (optMap.get(cid) ?? cid).toLowerCase().includes(searchLower),
          );
        }
        if (!nameMatch && !ansMatch) continue;
      }
      matched.push(rec);
    }

    const offset = q.cursor ? Math.max(0, Number.parseInt(q.cursor, 10) || 0) : 0;
    const limit = Math.max(1, Math.min(200, q.limit || 50));
    const items = matched.slice(offset, offset + limit);
    const nextCursor = offset + items.length < matched.length ? String(offset + items.length) : null;
    return { items, nextCursor, total: matched.length };
  }

  async getAllSubmissions(
    deckId: DeckId,
    sessionId: SessionId,
    slideId?: SlideId,
  ): Promise<SubmissionRecord[]> {
    const subKey = this.kSub(deckId, sessionId);
    const out: SubmissionRecord[] = [];
    let cursor = '0';
    do {
      const res = await this.cmd<[string, string[]]>([
        'HSCAN',
        subKey,
        cursor,
        'COUNT',
        500,
      ]);
      cursor = res[0];
      const kv = res[1] ?? [];
      for (let i = 1; i < kv.length; i += 2) {
        const raw = kv[i];
        if (!raw) continue;
        try {
          const rec = JSON.parse(raw) as SubmissionRecord;
          if (!slideId || rec.slideId === slideId) {
            out.push(rec);
          }
        } catch {
          // Ignore
        }
      }
    } while (cursor !== '0');
    out.sort((a, b) => a.submittedAt - b.submittedAt);
    return out;
  }

  async getWordRespondents(
    deckId: DeckId,
    sessionId: SessionId,
    slideId: SlideId,
    key: string,
  ): Promise<WordRespondentsResult> {
    const [scoreRaw, textRaw, names] = await this.pipeline([
      ['ZSCORE', this.kWc(deckId, sessionId, slideId), key],
      ['HGET', this.kWcText(deckId, sessionId, slideId), key],
      ['LRANGE', this.kWcNames(deckId, sessionId, slideId, key), 0, LIMITS.wcTooltipNamesMax - 1],
    ]);
    return {
      key,
      text: (textRaw as string | null) || key,
      count: scoreRaw ? Number(scoreRaw) : 0,
      names: (names as string[] | null) ?? [],
    };
  }

  async countParticipants(deckId: DeckId, sessionId: SessionId): Promise<number> {
    return this.cmd<number>(['HLEN', this.kParticipants(deckId, sessionId)]);
  }

  async getSessionStats(
    deckId: DeckId,
    sessionIds: SessionId[],
  ): Promise<Record<SessionId, SessionStats>> {
    if (sessionIds.length === 0) return {};
    const cmds: (string | number)[][] = [];
    for (const sid of sessionIds) {
      cmds.push(['ZCARD', this.kSubAll(deckId, sid)]);
      cmds.push(['HLEN', this.kParticipants(deckId, sid)]);
    }
    const res = await this.pipeline(cmds);
    const out: Record<SessionId, SessionStats> = {};
    sessionIds.forEach((sid, idx) => {
      out[sid] = {
        responseCount: Number(res[idx * 2] ?? 0),
        participantCount: Number(res[idx * 2 + 1] ?? 0),
      };
    });
    return out;
  }

  async touchOnline(deckId: DeckId, pid: ParticipantId): Promise<void> {
    const key = this.kOnline(deckId);
    await this.pipeline([
      ['ZADD', key, Date.now(), pid],
      ['EXPIRE', key, TTL_30D],
    ]);
  }

  async countOnline(deckId: DeckId, windowMs: number = POLL_INTERVALS.onlineWindowMs): Promise<number> {
    const key = this.kOnline(deckId);
    const cutoff = Date.now() - windowMs;
    const [, count] = await this.pipeline([
      ['ZREMRANGEBYSCORE', key, '-inf', cutoff],
      ['ZCARD', key],
    ]);
    return Number(count ?? 0);
  }

  async getVersionAndOnline(
    deckId: DeckId,
    windowMs: number = POLL_INTERVALS.onlineWindowMs,
  ): Promise<{ version: number; onlineParticipants: number }> {
    const onlineKey = this.kOnline(deckId);
    const cutoff = Date.now() - windowMs;
    const [verRaw, , onlineRaw] = await this.pipeline([
      ['GET', this.kVer(deckId)],
      ['ZREMRANGEBYSCORE', onlineKey, '-inf', cutoff],
      ['ZCARD', onlineKey],
    ]);
    return {
      version: verRaw ? Number(verRaw) : 0,
      onlineParticipants: Number(onlineRaw ?? 0),
    };
  }

  async incrementReaction(deckId: DeckId, sessionId: SessionId): Promise<number> {
    const key = this.kReact(deckId, sessionId);
    const [count] = await this.pipeline([
      ['INCR', key],
      ['EXPIRE', key, TTL_30D],
      ['INCR', this.kVer(deckId)],
    ]);
    return Number(count ?? 0);
  }

  async getReactionCount(deckId: DeckId, sessionId: SessionId): Promise<number> {
    const raw = await this.cmd<string | null>(['GET', this.kReact(deckId, sessionId)]);
    return raw ? Number(raw) : 0;
  }

  async hit(
    bucketKey: string,
    limit: number,
    windowS: number,
  ): Promise<{ allowed: boolean; retryAfterS: number }> {
    const nowS = Math.floor(Date.now() / 1000);
    const win = Math.floor(nowS / windowS);
    const key = `ml:rl:${bucketKey}:${win}`;
    const [count] = await this.pipeline([
      ['INCR', key],
      ['EXPIRE', key, windowS + 1],
    ]);
    const c = Number(count ?? 0);
    if (c > limit) {
      const retryAfterS = Math.max(1, (win + 1) * windowS - nowS);
      return { allowed: false, retryAfterS };
    }
    return { allowed: true, retryAfterS: 0 };
  }

  async listAllUsers(): Promise<UserAccount[]> {
    const raws = await this.cmd<string[]>(['HVALS', this.kUsers()]);
    if (!Array.isArray(raws) || raws.length === 0) return [];
    const out: UserAccount[] = [];
    for (const raw of raws) {
      if (typeof raw !== 'string' || !raw) continue;
      try {
        const u = JSON.parse(raw) as StoredUser;
        out.push(this.toPublicUser(u));
      } catch {
        // ignore malformed
      }
    }
    out.sort((a, b) => b.createdAt - a.createdAt);
    return out;
  }

  async recordAnalyticsEvent(item: GeoActivityItem): Promise<void> {
    const field =
      item.event === 'visit'
        ? 'visits'
        : item.event === 'join'
          ? 'joins'
          : item.event === 'submit'
            ? 'submissions'
            : 'signups';
    const dateKey = new Date(item.at + 7 * 3600_000).toISOString().slice(0, 10);
    const dailyKey = `ml:an:daily:${dateKey}`;
    const country = item.country || 'UNKNOWN';
    const cityKey = `${item.city || 'Unknown'}|${item.region || ''}|${country}`;

    await this.pipeline([
      ['HINCRBY', 'ml:an:totals', field, 1],
      ['HINCRBY', dailyKey, field, 1],
      ['EXPIRE', dailyKey, 90 * 24 * 60 * 60],
      ['HINCRBY', 'ml:an:country', country, 1],
      ['HINCRBY', 'ml:an:city', cityKey, 1],
      ['HINCRBY', 'ml:an:device', item.device, 1],
      ['LPUSH', 'ml:an:recent', JSON.stringify(item)],
      ['LTRIM', 'ml:an:recent', 0, 39],
    ]);
  }

  async getAnalyticsSnapshot(days = 14): Promise<AnalyticsSnapshot> {
    const now = Date.now();
    const dates: string[] = [];
    for (let i = days - 1; i >= 0; i--) {
      dates.push(new Date(now + 7 * 3600_000 - i * 86_400_000).toISOString().slice(0, 10));
    }

    const cmds: (string | number)[][] = [
      ['HGETALL', 'ml:an:totals'],
      ['HGETALL', 'ml:an:country'],
      ['HGETALL', 'ml:an:city'],
      ['HGETALL', 'ml:an:device'],
      ['LRANGE', 'ml:an:recent', 0, 39],
      ...dates.map((d) => ['HGETALL', `ml:an:daily:${d}`] as (string | number)[]),
    ];
    const results = await this.pipeline(cmds);

    const toHash = (raw: unknown): Record<string, number> => {
      const out: Record<string, number> = {};
      if (Array.isArray(raw)) {
        for (let i = 0; i + 1 < raw.length; i += 2) {
          out[String(raw[i])] = Number(raw[i + 1] ?? 0);
        }
      } else if (raw && typeof raw === 'object') {
        for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
          out[k] = Number(v ?? 0);
        }
      }
      return out;
    };

    const totalsHash = toHash(results[0]);
    const countries = toHash(results[1]);
    const cities = toHash(results[2]);
    const devicesHash = toHash(results[3]);
    const recentRaw = Array.isArray(results[4]) ? (results[4] as string[]) : [];
    const recentEvents: GeoActivityItem[] = [];
    for (const s of recentRaw) {
      if (typeof s !== 'string') continue;
      try {
        recentEvents.push(JSON.parse(s) as GeoActivityItem);
      } catch {
        // ignore
      }
    }

    const daily = dates.map((date, idx) => {
      const h = toHash(results[5 + idx]);
      return {
        date,
        visits: h.visits ?? 0,
        joins: h.joins ?? 0,
        submissions: h.submissions ?? 0,
        signups: h.signups ?? 0,
      };
    });

    return {
      totals: {
        visits: totalsHash.visits ?? 0,
        joins: totalsHash.joins ?? 0,
        submissions: totalsHash.submissions ?? 0,
        signups: totalsHash.signups ?? 0,
      },
      daily,
      countries,
      cities,
      devices: {
        mobile: devicesHash.mobile ?? 0,
        tablet: devicesHash.tablet ?? 0,
        desktop: devicesHash.desktop ?? 0,
      },
      recentEvents,
    };
  }
}
