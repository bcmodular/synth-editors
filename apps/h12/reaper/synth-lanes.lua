-- Switches a synth's tracks in Reaper between their MIDI lane and their Audio lane (docs/h12-deck.md › Playback ›
-- the Reaper side). A synth's tracks are those whose audio hardware output is the synth's USB output, the one its
-- channel on the Wing has as its alternate input; whatever they are called, and however many there are, they switch
-- together. Each has fixed item lanes named "MIDI" and "Audio".
--
-- States:
--   write      the MIDI lane plays, the track records MIDI
--   capture    the MIDI lane plays, the track records audio (mono if its hardware output is mono, else stereo)
--   playback   the Audio lane plays, the track is disarmed
--
-- What to switch comes from one of two places:
--   Reaper's web remote, in one request: the arguments, this script's action, and what it did
--       /_/SET/EXTSTATE/synth-lanes/args/25%20playback;_RS<this action's ID>;GET/EXTSTATE/synth-lanes/result
--     "25": the first USB output of the pair; "all": every track with both lanes. The result starts "ok" or "error".
--   Or this file's own name, for running by hand from the action list (a copy per synth and state):
--       Synth lanes - USB 25 - playback.lua, Synth lanes - all - write.lua
--
-- It sets which lane plays and the track's record mode. It leaves alone the record input's source (the MIDI device
-- or the audio input), which lane is recorded into (the lane menu's Recording → Record into lane), and arming for
-- write and capture.

local SECTION = "synth-lanes"

-- Record modes: "Record: input (force mono / stereo / MIDI)". From memory of the project file's values, not from
-- Reaper's documentation, which lists only 0–8.
local FORCE_MONO, FORCE_STEREO, FORCE_MIDI = 12, 13, 15
local MONO = 1024 -- on a hardware output's I_DSTCHAN: mixed to mono
local HARDWARE = 1 -- the send category of hardware outputs

local STATES = {
  write = { lane = "midi", mode = function() return FORCE_MIDI end },
  capture = { lane = "midi", mode = function(mono) return mono and FORCE_MONO or FORCE_STEREO end },
  playback = { lane = "audio", disarm = true },
}

-- "25 playback" from the web remote (taken, so a later run by hand doesn't see it), else from the file's name.
local function arguments()
  local sent = reaper.GetExtState(SECTION, "args")
  if sent ~= "" then
    reaper.DeleteExtState(SECTION, "args", false)
    local usb, state = sent:match("^(%S+)%s+(%S+)$")
    return usb, state, true
  end
  local _, path = reaper.get_action_context()
  local usb, state = path:match("Synth lanes %- (.+) %- (%a+)%.lua$")
  return usb and usb:gsub("^USB ", ""), state, false
end

-- The track's hardware output to that USB output (1 is the device's first), or with no number, its first one.
local function outputTo(track, usb)
  for i = 0, reaper.GetTrackNumSends(track, HARDWARE) - 1 do
    local to = math.floor(reaper.GetTrackSendInfo_Value(track, HARDWARE, i, "I_DSTCHAN"))
    if not usb or (to & 1023) == usb - 1 then return to end
  end
end

-- The lane with that name (0 is the top one), if the track has fixed lanes and one is called that.
local function laneNamed(track, name)
  if reaper.GetMediaTrackInfo_Value(track, "I_FREEMODE") ~= 2 then return end
  for i = 0, reaper.GetMediaTrackInfo_Value(track, "I_NUMFIXEDLANES") - 1 do
    local _, its = reaper.GetSetMediaTrackInfo_String(track, "P_LANENAME:" .. i, "", false)
    if its:lower() == name then return i end
  end
end

local function apply(track, lane, state, output)
  reaper.SetMediaTrackInfo_Value(track, "C_LANEPLAYS:" .. lane, 1) -- plays alone
  if state.mode then reaper.SetMediaTrackInfo_Value(track, "I_RECMODE", state.mode(output & MONO ~= 0)) end
  if state.disarm then reaper.SetMediaTrackInfo_Value(track, "I_RECARM", 0) end
end

-- Switches every track with that output and both lanes; returns how many, and the names of those with the output
-- but without the lanes.
local function switch(usb, state)
  local done, skipped = 0, {}
  for i = 0, reaper.CountTracks(0) - 1 do
    local track = reaper.GetTrack(0, i)
    local output = outputTo(track, usb)
    local lane = output and laneNamed(track, state.lane)
    if lane then
      apply(track, lane, state, output)
      done = done + 1
    elseif output and usb then
      local _, name = reaper.GetTrackName(track)
      skipped[#skipped + 1] = name
    end
  end
  return done, skipped
end

local function outcome(usb, what, stateName, done, skipped)
  local without = #skipped > 0 and (" (without MIDI and Audio lanes: " .. table.concat(skipped, ", ") .. ")") or ""
  if done == 0 then return "error: no track with MIDI and Audio lanes sends to " .. what .. without end
  return "ok: " .. done .. (done == 1 and " track" or " tracks") .. " to " .. stateName .. without
end

local function run(usbText, stateName)
  local state = STATES[stateName or ""]
  local usb = tonumber(usbText)
  if not state or not (usb or usbText == "all") then
    return 'error: needs a USB output (or "all") and write, capture or playback; got "' .. tostring(usbText) .. " " .. tostring(stateName) .. '"'
  end
  local what = usb and ("USB " .. usbText) or "a hardware output"
  reaper.Undo_BeginBlock()
  local done, skipped = switch(usb, state)
  reaper.Undo_EndBlock("Synth lanes: " .. what .. " to " .. stateName, -1)
  reaper.UpdateTimeline()
  reaper.UpdateArrange()
  return outcome(usb, what, stateName, done, skipped)
end

local usbText, stateName, remote = arguments()
local result = run(usbText, stateName)
-- The web remote reads the result; by hand, a problem shows in a box.
if remote then reaper.SetExtState(SECTION, "result", result, false)
elseif result:sub(1, 2) ~= "ok" then reaper.ShowMessageBox(result, "Synth lanes", 0) end
