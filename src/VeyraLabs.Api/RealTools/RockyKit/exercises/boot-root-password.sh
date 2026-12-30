TITLE="Get back in: the root password is lost"
AREA=boot MINUTES=8

setup() {
  remember NEWPASS "$(pick Harbor Maple Quartz Falcon)-$((RANDOM % 90 + 10))x"
  # Take away every other way in, and keep what is needed to put it back.
  mkdir -p "$STATE/locked/sudoers.d"
  mv /etc/sudoers.d/* "$STATE/locked/sudoers.d/" 2>/dev/null
  if id -nG student | grep -qw wheel; then gpasswd -d student wheel >/dev/null; touch "$STATE/locked/student-wheel"; fi
  echo "root:$(head -c 18 /dev/urandom | base64)" | chpasswd
  passwd -l student >/dev/null
}

giveup() {
  echo "root:redhat" | chpasswd
  restore_access
  echo "The root password is 'redhat' again."
}

after_pass() { giveup; echo "(Your sudo access is back.)"; }

task() {
  cat <<END
Nobody knows the root password, and no other account can log in or use sudo.

Reset the machine from VMware (VM, Power, Reset), interrupt the boot,
and set the root password to:   $NEWPASS

Write that down now. Then let the machine boot normally, log in as root on the
console and run the check.
END
}

check() {
  expect "the root password is the one asked for" python3 -W ignore -c "
import crypt, spwd, sys
h = spwd.getspnam('root').sp_pwdp
sys.exit(0 if crypt.crypt('$NEWPASS', h) == h else 1)"
  expect "/etc/shadow has its correct SELinux label" matchpathcon -V /etc/shadow
  expect "no SELinux relabel is still waiting" test ! -e /.autorelabel
}
