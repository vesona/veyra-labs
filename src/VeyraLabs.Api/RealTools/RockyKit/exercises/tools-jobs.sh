TITLE="Foreground, background and priority"
AREA=tools MINUTES=6 REBOOT=no

setup() {
  pkill -f '/usr/local/bin/slowjob' 2>/dev/null
  rm -rf /tmp/jobs-practice; mkdir -m 1777 /tmp/jobs-practice
  cat > /usr/local/bin/slowjob <<'END'
#!/bin/bash
# Waits for ever and notes when it is paused and continued.
trap 'echo continued >> /tmp/jobs-practice/$1.events' CONT
echo $$ > /tmp/jobs-practice/$1.pid
while :; do sleep 1; done
END
  chmod 755 /usr/local/bin/slowjob; restorecon /usr/local/bin/slowjob
  remember A "$(pick alpha delta kappa)"
  remember B "$(pick beta omega sigma)"
  remember C "$(pick gamma theta lambda)"
  remember NICE "$(pick 5 10 15)"
  nohup /usr/local/bin/slowjob "$C" >/dev/null 2>&1 &
}

task() {
  cat <<END
Stay in one shell for steps 1 to 3 (use your own login, not root).
1. Start  slowjob $A  in the foreground. Pause it, then let it go on in the background.
2. Start  slowjob $B  in the background with a niceness of $NICE.
3. A job called  slowjob $C  is already running as root. Find it and end it.
Leave $A and $B running, and check from a second login.
END
}

check() {
  local pa pb
  pa=$(cat /tmp/jobs-practice/$A.pid 2>/dev/null); pb=$(cat /tmp/jobs-practice/$B.pid 2>/dev/null)
  expect "slowjob $A is running, not paused" sh -c "ps -o stat= -p ${pa:-0} | grep -q '^S'"
  expect "it was paused and continued" grep -q continued "/tmp/jobs-practice/$A.events"
  expect "slowjob $A is in the background" sh -c "ps -o stat= -p ${pa:-0} | grep -vq '+'"
  expect "slowjob $B is running" sh -c "ps -p ${pb:-0}"
  expect "slowjob $B has niceness $NICE" test "$(ps -o ni= -p "${pb:-0}" 2>/dev/null | tr -d ' ')" = "$NICE"
  expect "slowjob $C has ended" sh -c "! pgrep -f '[s]lowjob $C'"
}
