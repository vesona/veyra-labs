TITLE="Log in to another server with a key"
AREA=users MINUTES=8 SERVERB=yes

setup() {
  lab_net || return 1
  need_serverb
  remember RUSER "$(pick ops deploy backup)"
  remember FILE "report-$RANDOM.txt"
  echo "$FILE ready" > "/home/student/$FILE"; chown student: "/home/student/$FILE"
  rm -rf /home/student/.ssh
  # serverb forgets keys from earlier attempts.
  curl -s --max-time 10 "http://serverb:8800/forget/$RUSER" >/dev/null || { echo "serverb did not answer."; return 1; }
}

task() {
  cat <<END
As the user student (su - student):
1. Create an SSH key pair without a passphrase.
2. Set up key login to the user $RUSER on serverb. That user's password is redhat.
3. Copy the file ~/$FILE to the home directory of $RUSER on serverb.
END
}

check() {
  local ssh="ssh -o BatchMode=yes -o ConnectTimeout=8 -o StrictHostKeyChecking=accept-new $RUSER@serverb"
  expect "student logs in to $RUSER@serverb with a key, no password" runuser -l student -c "$ssh true"
  expect "the file arrived" runuser -l student -c "$ssh grep -q ready $FILE"
  expect "~/.ssh is private" test "$(stat -c %a /home/student/.ssh 2>/dev/null)" = 700
}
