TITLE="Keep one page online with Docker and with Podman"
AREA=containers
REBOOT=yes

LEARNER=student

# A command as the learner, without root, with their own systemd.
as_learner() {
  local uid; uid=$(id -u "$LEARNER")
  (cd / && runuser -u "$LEARNER" -- env HOME="/home/$LEARNER" XDG_RUNTIME_DIR="/run/user/$uid" "$@")
}

# The process that listens on a TCP port of this machine.
listener() { ss -ltnpH "sport = :$1" | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2; }

# Containers and what starts them, Docker's and both kinds of Podman, are removed. Images stay.
clear_containers() {
  local unit service ids home=/home/$LEARNER
  for unit in $(grep -lsE 'podman|docker' "$home"/.config/systemd/user/*.service /etc/systemd/system/*.service); do
    case $unit in */container-kit-*) continue ;; esac
    if [[ $unit == "$home"/* ]]; then as_learner systemctl --user disable --now "${unit##*/}" >/dev/null 2>&1
    else systemctl disable --now "${unit##*/}" >/dev/null 2>&1; fi
    rm -f -- "${unit:?}"
  done
  for unit in "$home"/.config/containers/systemd/*.container /etc/containers/systemd/*.container; do
    [ -e "$unit" ] || continue
    service=$(basename "$unit" .container).service
    if [[ $unit == "$home"/* ]]; then as_learner systemctl --user stop "$service" >/dev/null 2>&1
    else systemctl stop "$service" >/dev/null 2>&1; fi
    rm -f -- "${unit:?}"
  done
  systemctl daemon-reload
  as_learner systemctl --user daemon-reload >/dev/null 2>&1
  as_learner systemctl --user disable podman-restart.service >/dev/null 2>&1
  systemctl disable podman-restart.service >/dev/null 2>&1
  ids=$(docker ps -aq); [ -z "$ids" ] || docker rm -f $ids >/dev/null
  as_learner podman rm -af >/dev/null 2>&1
  podman rm -af >/dev/null 2>&1
  loginctl disable-linger "$LEARNER" >/dev/null 2>&1
  return 0
}

start() {
  clear_containers
  rm -rf -- "/home/${LEARNER:?}/site"
  install -d -o "$LEARNER" -g "$LEARNER" "/home/$LEARNER/site"
  echo "Status board: line $RANDOM is open." > "/home/$LEARNER/site/index.html"
  cp "/home/$LEARNER/site/index.html" "$HOME_DIR/page"
  chown "$LEARNER:$LEARNER" "/home/$LEARNER/site/index.html"
  restorecon -R "/home/$LEARNER/site"
  task
}

task() {
  cat <<END
The team's status page is the file /home/student/site/index.html.
Serve it with nginx twice, side by side:

- with Docker, on port 8081 of this machine
- with Podman, on port 8082, run by student without root

Both must show the page again after a restart, with nobody signing in.
Use the image docker.io/library/nginx:alpine (about 25 MB, downloaded once by each tool).
END
}

check() {
  local one two PAGE
  PAGE=$(cat "$HOME_DIR/page")
  # Containers may still be coming up just after a restart.
  for _ in $(seq 30); do
    curl -fs -m 2 http://127.0.0.1:8081/ >/dev/null && curl -fs -m 2 http://127.0.0.1:8082/ >/dev/null && break
    sleep 1
  done
  expect "Port 8081 serves the page" test "$(curl -fs -m 5 http://127.0.0.1:8081/)" = "$PAGE"
  expect "Port 8082 serves the page" test "$(curl -fs -m 5 http://127.0.0.1:8082/)" = "$PAGE"
  one=$(listener 8081); two=$(listener 8082)
  if [ -n "$one" ] && grep -qE '/docker[.-]' "/proc/$one/cgroup" && [ -n "$(docker ps -q)" ]; then ok "Docker serves port 8081"
  else no "Docker serves port 8081"; fi
  if [ -n "$two" ] && [ "$(ps -o user= -p "$two" | tr -d ' ')" = "$LEARNER" ] && [ -n "$(as_learner podman ps -q)" ]; then
    ok "student's own Podman serves port 8082, without root"
  else no "student's own Podman serves port 8082, without root"; fi
  # The app signs in as student to check, which starts student's own services. So that is checked by itself.
  if [ -n "$two" ] && { [ "$(loginctl show-user "$LEARNER" -P Linger 2>/dev/null)" = yes ] || grep -q '/system.slice/' "/proc/$two/cgroup"; }; then
    ok "The Podman page starts with nobody signing in"
  else no "The Podman page starts with nobody signing in"; fi
}
