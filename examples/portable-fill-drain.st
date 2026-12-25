PROGRAM Portable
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
  Running : BOOL;
  HiDelay : TON;
END_VAR

(* Plain IEC 61131-3 with no vendor extensions.
   Press Export to see the same program as Siemens SCL. *)
Running := (Start OR Running) AND NOT Stop;
Pump    := Running AND (Level < 30.0 OR (Pump AND Level < 80.0));
Valve   := Running AND NOT Pump;

(* the timer call is the line that changes most between vendors *)
HiDelay(IN := Level >= 90.0, PT := T#2s);
HiAlm := HiDelay.Q;
Lamp  := Running;

END_PROGRAM
