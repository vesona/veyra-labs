# Runs one task of a Linux kit on the practice server, as root: run.sh start|check <task>.
#
# A task is one file in exercises/ with:
#   TITLE="..."   shown in the list
#   AREA=name     one word
#   REBOOT=no     yes: check only counts after a real restart of the machine
#   start()       builds the task from nothing and prints what to do
#   check()       calls ok / no; reads the finished state, never the commands typed

KIT=$(cd "$(dirname "$0")" && pwd)
HOME_DIR=${KIT%/kit}   # where what the learner works on is kept between runs
export CLAB_VERSION_CHECK=disable   # Containerlab would ask GitHub for a newer version each time

ok() { echo "ok  $1"; }
no() { echo "NO  $1"; FAILED=1; }
# expect "what should be true" command args...
expect() { local text=$1; shift; if "$@" >/dev/null 2>&1; then ok "$text"; else no "$text"; fi; }
# until_ok seconds command args...: gives the network time to settle.
until_ok() { local end=$((SECONDS + $1)); shift; until "$@" >/dev/null 2>&1; do [ $SECONDS -lt $end ] || return 1; sleep 1; done; }

REBOOT=no
. "$KIT/exercises/$2.sh" || exit 1
FAILED=0
boot=/proc/sys/kernel/random/boot_id   # changes at every start of the machine
case $1 in
  start) start && cat $boot > "$HOME_DIR/$2.boot" ;;
  check)
    if [ "$REBOOT" = yes ] && cmp -s $boot "$HOME_DIR/$2.boot"; then
      echo "Not restarted since you started this task. Restart the machine, then check."
      exit 2
    fi
    check; exit $FAILED ;;
esac
