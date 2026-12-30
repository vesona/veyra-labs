TITLE="Change the boot loader"
AREA=boot MINUTES=7

setup() {
  local k
  for k in audit_backlog_limit loglevel transparent_hugepage; do grubby --update-kernel=ALL --remove-args="$k" >/dev/null; done
  sed -i 's/^GRUB_TIMEOUT=.*/GRUB_TIMEOUT=5/' /etc/default/grub
  grub2-mkconfig -o /boot/grub2/grub.cfg >/dev/null 2>&1
  remember ARG "$(pick audit_backlog_limit=8192 loglevel=4 transparent_hugepage=never)"
  remember TIMEOUT "$(pick 7 8 12 15)"
}

task() {
  cat <<END
1. Add the kernel argument  $ARG  to every installed kernel, permanently.
2. Make the boot menu wait $TIMEOUT seconds.
END
}

check() {
  expect "the running kernel was started with $ARG" grep -qw -- "$ARG" /proc/cmdline
  local total with
  total=$(grubby --info=ALL | grep -c '^args=')
  with=$(grubby --info=ALL | grep '^args=' | grep -cw -- "$ARG")
  expect "every boot entry has it" test "$total" = "$with"
  expect "the boot menu waits $TIMEOUT seconds (grub.cfg)" grep -Eq "set timeout=$TIMEOUT\b" /boot/grub2/grub.cfg
}
