PROGRAM InterviewTimers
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
  Running : BOOL;
  Confirm : TON;     (* question 2: TON confirms a condition that lasts *)
  RunOn   : TOF;     (* question 2: TOF keeps an output on after its input drops *)
  Starts  : CTU;     (* CTU counts rising edges: a held button counts once *)
END_VAR

Running := (Start OR Running) AND NOT Stop;
Pump    := Running AND Level < 85.0;

(* high alarm only after the level has stayed high for 2 s *)
Confirm(IN := Level >= 80.0, PT := T#2s);
HiAlm := Confirm.Q;

(* the lamp, like a cooling fan, stays on 4 s after the pump stops *)
RunOn(IN := Pump, PT := T#4s);
Lamp := RunOn.Q;

(* count how many times START was pressed *)
Starts(CU := Start, R := FALSE, PV := 100);

END_PROGRAM
