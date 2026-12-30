TITLE="Find the answer on the machine, without the internet"
AREA=tools MINUTES=10 REBOOT=no

# question|accepted answer (extended regular expression, matched against the whole line)
QUESTIONS=(
  "Which useradd option sets the date an account expires? (the short or long option)|-e|--expiredate"
  "Which chage option sets the date of the last password change?|-d|--lastday"
  "Which systemd timer setting runs a missed job after the machine was off?|Persistent(=(true|yes))?"
  "Which fstab mount option lets the boot go on when the device is missing?|nofail"
  "Which sshd_config keyword limits which users may log in?|AllowUsers"
  "Which tar option uses bzip2?|-j|--bzip2"
  "Which nmcli property holds extra IPv4 routes?|ipv4\.routes"
  "Which firewall-cmd option lists everything in every zone?|--list-all-zones"
  "Which semanage subcommand manages file labelling rules?|fcontext|semanage fcontext"
  "In which manual section number is the page about the fstab file format?|5"
  "Which find test matches files owned by a user name?|-user"
  "Which journalctl option shows only the current boot?|-b( ?0)?|--boot(=0)?"
  "Which grep option reverses the match?|-v|--invert-match"
  "Which lvextend option also grows the file system?|-r|--resizefs"
)

setup() {
  dnf -q -y install man-db man-pages >/dev/null || return 1
  local picked; picked=$(shuf -i 0-$((${#QUESTIONS[@]} - 1)) -n 6 | tr '\n' ' ')
  remember PICKED "$picked"
  install -m 666 /dev/null /tmp/answers.txt
}

task() {
  echo "Use only man, --help and /usr/share/doc. Write one answer per line into /tmp/answers.txt."
  echo
  local i n=1
  for i in $PICKED; do echo "$n. ${QUESTIONS[$i]%%|*}"; n=$((n + 1)); done
}

check() {
  local i n=1 answer
  for i in $PICKED; do
    answer=$(sed -n "${n}p" /tmp/answers.txt | sed -E 's/^[[:space:]]*([0-9]+\.[[:space:]]+)?//; s/[[:space:]]+$//')
    expect "answer $n" grep -qxE -- "(${QUESTIONS[$i]#*|})" <<<"$answer"
    n=$((n + 1))
  done
}
