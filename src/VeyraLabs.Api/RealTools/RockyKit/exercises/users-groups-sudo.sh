TITLE="Users, groups, password rules, sudo and a shared folder"
AREA=users MINUTES=12

setup() {
  local u g
  for u in nadia omar priya lena tomas; do userdel -r "$u" >/dev/null 2>&1; done
  for g in auditors builders writers; do groupdel "$g" >/dev/null 2>&1; rm -rf "/srv/$g"; rm -f "/etc/sudoers.d/$g"; done
  local names; read -r -a names <<<"$(shuf -e nadia omar priya lena tomas | tr '\n' ' ')"
  remember U1 "${names[0]}"
  remember U2 "${names[1]}"
  remember U3 "${names[2]}"
  remember GRP "$(pick auditors builders writers)"
  remember UID3 "$((RANDOM % 400 + 2100))"
  remember DAYS "$(pick 30 45 60 90)"
  remember MASK "$(pick 027 007 077)"
}

task() {
  cat <<END
1. Create the group $GRP. Create the users $U1 and $U2 with $GRP as an extra group.
2. Create the user $U3 with UID $UID3, no interactive shell and not in $GRP.
3. Give $U1, $U2 and $U3 the password  Practice-2027
4. $U1 must change the password at least every $DAYS days.
   $U2 must choose a new password at the next login.
5. Members of $GRP may run /usr/bin/systemctl with sudo, and nothing else.
6. /srv/$GRP: members of $GRP can create files there, new files belong to the
   group $GRP, and nobody else can look inside.
7. New files that $U1 creates from now on follow a umask of $MASK.
END
}

check() {
  local u
  expect "group $GRP exists" getent group "$GRP"
  for u in "$U1" "$U2"; do
    expect "$u is in $GRP" sh -c "id -nG $u | grep -qw $GRP"
  done
  expect "$U3 has UID $UID3" test "$(id -u "$U3" 2>/dev/null)" = "$UID3"
  expect "$U3 cannot log in to a shell" sh -c "getent passwd $U3 | grep -qE ':(/usr)?/s?bin/(nologin|false)$'"
  expect "$U3 is not in $GRP" sh -c "id $U3 && ! id -nG $U3 | grep -qw $GRP"
  for u in "$U1" "$U2" "$U3"; do
    expect "$u has the password" python3 -W ignore -c "
import crypt, spwd, sys
h = spwd.getspnam('$u').sp_pwdp
sys.exit(0 if crypt.crypt('Practice-2027', h) == h else 1)"
  done
  expect "$U1 must change it every $DAYS days" test "$(getent shadow "$U1" | cut -d: -f5)" = "$DAYS"
  expect "$U2 must change it at the next login" test "$(getent shadow "$U2" | cut -d: -f3)" = 0
  expect "the sudo rules have no errors" visudo -c
  expect "$U2 may run systemctl with sudo" sudo -l -U "$U2" /usr/bin/systemctl
  expect "$U2 may not run other commands with sudo" sh -c "! sudo -l -U $U2 /usr/bin/cat"
  expect "/srv/$GRP belongs to $GRP" test "$(stat -c %G "/srv/$GRP" 2>/dev/null)" = "$GRP"
  expect "a member can create files and they get the group $GRP" sh -c "f=/srv/$GRP/.probe; runuser -u $U2 -- touch \$f && test \$(stat -c %G \$f) = $GRP; r=\$?; rm -f \$f; exit \$r"
  expect "others cannot look inside" sh -c "! runuser -u $U3 -- ls /srv/$GRP"
  expect "$U1 gets umask $MASK at login" sh -c "runuser -l $U1 -c umask | grep -qx 0$MASK"
}
