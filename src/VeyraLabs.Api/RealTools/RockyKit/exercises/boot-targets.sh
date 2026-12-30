TITLE="Boot targets: by default, and once from the boot menu"
AREA=boot MINUTES=10

setup() {
  systemctl set-default graphical.target >/dev/null 2>&1
  rm -f /root/target-once.txt
  remember ONCE "$(pick rescue emergency)"
}

task() {
  cat <<END
1. This server has no desktop. Make it boot into the multi-user target by default.
2. Reboot, and from the boot menu start it just once in the $ONCE target.
   There, save the state of that target:
       systemctl is-active $ONCE.target > /root/target-once.txt
   (In the emergency target the root file system may need to be made writable first.)
3. Reboot normally.
END
}

check() {
  expect "the default target is multi-user" test "$(systemctl get-default)" = multi-user.target
  expect "this boot is a normal one" systemctl is-active multi-user.target
  expect "the server was started once in the $ONCE target" grep -qx active /root/target-once.txt
}
