-- Script MPV Gemio : bascule « Voix claires (5.1 → Stéréo + dynaudnorm) » à la volée.
-- Déclenché par le bouton dédié dans uosc ou la touche V.

local VOICE_LABEL = "gemio_voice"
local VOICE_FILTER = "@" .. VOICE_LABEL .. ":lavfi=[dynaudnorm=f=150:g=15:p=0.9:m=10:s=12]"

local function is_voice_boost_active()
  local af = mp.get_property_native("af") or {}
  for _, entry in ipairs(af) do
    if entry.label == VOICE_LABEL and entry.enabled ~= false then
      return true
    end
  end
  return false
end

local function toggle_voice_boost()
  if is_voice_boost_active() then
    mp.commandv("af", "remove", "@" .. VOICE_LABEL)
    mp.set_property("audio-channels", "auto-safe")
    mp.osd_message("Voix claires : OFF (Son original)", 2.6)
  else
    mp.set_property("audio-channels", "stereo")
    mp.set_property_bool("audio-normalize-downmix", true)
    mp.commandv("af", "add", VOICE_FILTER)
    mp.osd_message("Voix claires : ON (5.1 → Stéréo + normalisation)", 2.6)
  end
end

mp.register_script_message("gemio-toggle-voice", toggle_voice_boost)
