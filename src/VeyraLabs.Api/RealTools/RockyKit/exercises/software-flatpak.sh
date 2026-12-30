TITLE="Flatpak: add a repository, install and remove applications"
AREA=software MINUTES=6 SERVERB=yes

setup() {
  lab_net || return 1
  need_serverb
  dnf -q -y install flatpak >/dev/null || return 1
  local r
  flatpak uninstall --system -y --all >/dev/null 2>&1
  for r in $(flatpak remotes --system --columns=name 2>/dev/null); do flatpak remote-delete --system --force "$r" >/dev/null; done
  local apps=(Calculator Notes Timer) i=$((RANDOM % 3))
  remember REMOTE "$(pick labapps vendor softcenter)"
  remember ADD "org.example.${apps[i]}"
  remember DROP "org.example.${apps[(i + 1) % 3]}"
  # One application is already there, from an old repository, and has to go.
  flatpak remote-add --system --no-gpg-verify practice-old http://serverb:8800/flatpak >/dev/null || return 1
  flatpak install --system -y practice-old "$DROP" >/dev/null || return 1
}

task() {
  cat <<END
For the whole system (not one user):
1. Add a Flatpak remote called  $REMOTE . Its description file is
   http://serverb:8800/flatpak/lab.flatpakrepo
2. Install the application $ADD from it.
3. Remove the application $DROP .
END
}

check() {
  expect "the remote $REMOTE is configured for the system" sh -c "flatpak remotes --system --columns=name,url | grep -E '^$REMOTE[[:space:]]+http://serverb:8800/flatpak'"
  expect "$ADD is installed from $REMOTE" sh -c "flatpak list --system --app --columns=application,origin | grep -E '^$ADD[[:space:]]+$REMOTE$'"
  expect "$DROP is removed" sh -c "! flatpak list --system --app --columns=application | grep -qx $DROP"
}
