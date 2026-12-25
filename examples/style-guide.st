PROGRAM StyleGuide
VAR_INPUT
  Start : BOOL;
  Stop  : BOOL;
  Level : REAL;
END_VAR
VAR_OUTPUT
  Pump  : BOOL;
  Valve : BOOL;
  Lamp  : BOOL;
  HiAlm : BOOL;
END_VAR
VAR
  (* Limits with names and units. In TIA Portal or CODESYS
     these belong in a VAR CONSTANT section. *)
  rFillStop_pct  : REAL := 80.0;  (* stop filling here *)
  rFillStart_pct : REAL := 40.0;  (* refill below this *)
  rHiAlarm_pct   : REAL := 90.0;  (* high alarm *)
  xRunning       : BOOL;          (* START is momentary, so it is sealed in *)
  fbHiDelay      : TON;           (* ignores splashes shorter than 2 s *)
END_VAR

xRunning := (Start OR xRunning) AND NOT Stop;

(* Two limits, not one: a single limit would make the pump chatter *)
Pump  := xRunning AND (Level < rFillStart_pct OR (Pump AND Level < rFillStop_pct));
Valve := xRunning AND NOT Pump;

fbHiDelay(IN := Level >= rHiAlarm_pct, PT := T#2s);
HiAlm := fbHiDelay.Q;
Lamp  := xRunning;

END_PROGRAM
