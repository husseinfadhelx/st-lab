PROGRAM SelectNotPoint
VAR_INPUT
  Start : BOOL;
  Stop  : BOOL;
  Level : REAL;
END_VAR
VAR_OUTPUT
  Pump  : BOOL;
  Lamp  : BOOL;
  HiAlm : BOOL;
END_VAR
VAR
  Running  : BOOL;
  HighBand : BOOL;   (* tap it in the watch table to switch recipe *)
  Recipe   : INT;
  LoSP     : REAL;
  HiSP     : REAL;
END_VAR

(* A pointer would aim at "the active setpoints" somewhere in memory.
   CASE copies them in plain sight instead: every read and write is visible. *)
IF HighBand THEN
  Recipe := 2;
ELSE
  Recipe := 1;
END_IF;

CASE Recipe OF
  1:
    LoSP := 30.0;
    HiSP := 60.0;
  2:
    LoSP := 55.0;
    HiSP := 85.0;
ELSE
  (* unknown recipe: fall back to the safe band, never to a stale address *)
  LoSP := 30.0;
  HiSP := 60.0;
END_CASE;

Running := (Start OR Running) AND NOT Stop;
Pump  := Running AND (Level < LoSP OR (Pump AND Level < HiSP));
Lamp  := Running;
HiAlm := Level >= 95.0;

END_PROGRAM
