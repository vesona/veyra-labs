# Shared helpers for the practice kit. Every exercise file is sourced after this one.
#
# An exercise is one file in exercises/ with:
#   TITLE="..."        shown in the list
#   AREA=storage       one word
#   MINUTES=10         the time to aim for
#   REBOOT=yes         yes: check only counts after a real reboot
#   SERVERB=no         yes: needs the second machine
#   setup()  prepares the machine (safe to run again)
#   task()   prints what to do
#   check()  calls ok / no; reads the finished state, never the commands typed

KIT=/opt/rhcsa-kit
STATE=/var/lib/rhcsa-kit
CONF=/etc/rhcsa-kit.conf
[ -f "$CONF" ] && . "$CONF"

PASSED=0
FAILED=0
ok() { echo "ok  $1"; PASSED=$((PASSED + 1)); }
no() { echo "NO  $1"; FAILED=$((FAILED + 1)); }
# expect "what should be true" command args...
expect() { local text=$1; shift; if "$@" >/dev/null 2>&1; then ok "$text"; else no "$text"; fi; }

# Values that change between attempts.
pick() { local -a all=("$@"); echo "${all[RANDOM % ${#all[@]}]}"; }
remember() { printf '%s=%q\n' "$1" "$2" >> "$STATE/$ID.env"; printf -v "$1" '%s' "$2"; }

# The two spare disks, by their fixed hardware path (names like sdb can move between boots).
disk() { local p; [ "$1" = 1 ] && p=$DISK1 || p=$DISK2; readlink -f "/dev/disk/by-path/$p"; }

# Stop, unless this disk is safe to wipe.
assert_spare() {
  local d=$1 size
  [ -b "$d" ] || { echo "Spare disk not found: $d"; exit 1; }
  size=$(lsblk -bdno SIZE "$d")
  [ "$size" -le $((11 * 1024 * 1024 * 1024)) ] || { echo "$d is too large to be a spare disk. Stopping."; exit 1; }
  if lsblk -nro MOUNTPOINT "$d" | grep -qxE '/|/boot|/boot/efi|/usr|/var|/home'; then
    echo "$d holds the system. Stopping."; exit 1
  fi
}

# Put /etc/fstab back to how it was when the kit was installed.
reset_fstab() {
  cp /etc/fstab "$STATE/fstab.before-reset"
  cat "$STATE/fstab.pristine" > /etc/fstab
  systemctl daemon-reload
}

# Stop before touching anything if a volume group on a spare disk also holds part of the system
# (for example after "vgextend" of the system's own group with a spare disk).
assert_spares_alone() {
  local d1 d2 dev vg pv lv
  d1=$(disk 1); d2=$(disk 2)
  assert_spare "$d1"; assert_spare "$d2"
  for dev in $(lsblk -nrpo NAME "$d1" "$d2"); do
    vg=$(pvs --noheadings -o vg_name "$dev" 2>/dev/null | tr -d ' ')
    [ -n "$vg" ] || continue
    for pv in $(pvs --noheadings -o pv_name -S "vg_name=$vg"); do
      case $pv in "$d1"*|"$d2"*) ;; *)
        echo "Volume group $vg uses a spare disk and also $pv. Nothing was changed."
        echo "Take the spare disk out of it (vgreduce), or go back to your snapshot."
        exit 1 ;;
      esac
    done
    for lv in $(lvs --noheadings -o lv_path "$vg"); do
      if findmnt -rn -S "$lv" -o TARGET | grep -qxE '/|/boot|/boot/efi|/usr|/var|/home'; then
        echo "Volume group $vg holds the system. Nothing was changed."; exit 1
      fi
    done
  done
}

# Empty both spare disks and remove what earlier exercises built on them.
reset_disks() {
  local d part dev vg
  assert_spares_alone
  reset_fstab
  for d in "$(disk 1)" "$(disk 2)"; do
    for part in $(lsblk -nrpo NAME "$d" | tac); do
      swapoff "$part" 2>/dev/null
      while findmnt -rn -S "$part" >/dev/null 2>&1; do umount -l "$part" || break; done
    done
    for dev in $(lsblk -nrpo NAME "$d"); do
      vg=$(pvs --noheadings -o vg_name "$dev" 2>/dev/null | tr -d ' ')
      if [ -n "$vg" ]; then
        for lv in $(lvs --noheadings -o lv_path "$vg" 2>/dev/null); do swapoff "$lv" 2>/dev/null; umount -l "$lv" 2>/dev/null; done
        vgremove -qff -y "$vg" >/dev/null 2>&1
      fi
      pvremove -qff -y "$dev" >/dev/null 2>&1
    done
    for part in $(lsblk -nrpo NAME "$d" | tail -n +2 | tac); do wipefs -qa "$part"; done
    wipefs -qa "$d"
    blockdev --rereadpt "$d" 2>/dev/null
  done
  udevadm settle
}

# Exact size checks in MiB, so that MB instead of MiB fails.
size_mib() { echo $(( $(lsblk -bdno SIZE "$1") / 1048576 )); }
near() { local d=$(( $1 - $2 )); [ "${d#-}" -le "${3:-8}" ]; }

# True when /etc/fstab mounts the directory $2 by $1 (UUID or LABEL), written either way.
fstab_by() {
  local kind=$1 dir; [ "$kind" = UUID ] && dir=by-uuid || dir=by-label
  grep -Eq "^[[:space:]]*($kind=|/dev/disk/$dir/)[^[:space:]]+[[:space:]]+$2/?[[:space:]]" /etc/fstab
}

# The practice network card gets its normal address again.
lab_net() {
  local c
  [ -n "${LAB_NIC:-}" ] || return 0
  nmcli -t -f NAME,UUID con show | while IFS=: read -r c uuid; do
    if [ "$(nmcli -g connection.interface-name con show "$uuid")" = "$LAB_NIC" ]; then nmcli con delete "$uuid" >/dev/null; fi
  done
  nmcli con add type ethernet con-name lab ifname "$LAB_NIC" ipv4.method manual ipv4.addresses "$LAB_ADDR" \
    connection.autoconnect yes >/dev/null && nmcli con up lab >/dev/null
}

# serverb answers on the practice network.
need_serverb() {
  ping -c1 -W3 serverb >/dev/null 2>&1 && return 0
  echo "serverb does not answer. Start the second machine, then try again."; exit 1
}

# Every exercise also checks that the machine came up cleanly, as the exam would need.
boot_health() {
  expect "SELinux is enforcing" test "$(getenforce)" = Enforcing
  expect "SELinux stays enforcing after a reboot (/etc/selinux/config)" grep -qE '^SELINUX=enforcing' /etc/selinux/config
  expect "/etc/fstab has no errors (findmnt --verify)" findmnt --verify
  if awk '$1 !~ /^#/ && $4 ~ /(^|,)noauto(,|$)/' /etc/fstab | grep -q .; then
    no "no line in /etc/fstab is set to noauto"
  else
    ok "no line in /etc/fstab is set to noauto"
  fi
  if systemctl list-units --failed --plain --no-legend | grep -E '\.(mount|swap|automount) ' >/dev/null; then
    no "no mount or swap failed during boot"
  else
    ok "no mount or swap failed during boot"
  fi
}

# True when the device mounted at $1 is the device $2 (under whatever name).
mounted_from() {
  local src; src=$(findmnt -rn -o SOURCE --mountpoint "$1")
  [ -n "$src" ] && [ -b "$2" ] && [ "$(readlink -f "$src")" = "$(readlink -f "$2")" ]
}

# Undo the lockout of boot-root-password: student can log in and use sudo again.
restore_access() {
  [ -d "$STATE/locked" ] || return 0
  passwd -u student >/dev/null
  cp -p "$STATE/locked/sudoers.d/"* /etc/sudoers.d/ 2>/dev/null
  restorecon -R /etc/sudoers.d
  [ -f "$STATE/locked/student-wheel" ] && gpasswd -a student wheel >/dev/null
  rm -rf "$STATE/locked"
}

# What to prove for yourself before you reboot, as you would in the exam.
verify_habit() {
  case $1 in
    storage) echo "Before you reboot, prove it: mount -a, findmnt --verify, lsblk -f, swapon --show" ;;
    boot)    echo "Before you reboot, prove it: findmnt --verify, grubby --info=ALL, systemctl get-default" ;;
    network) echo "Before you reboot, prove it: nmcli con show, ip a, firewall-cmd --list-all --permanent" ;;
    security) echo "Before you reboot, prove it: ls -Z, getsebool, systemctl is-enabled, firewall-cmd --list-all --permanent" ;;
    users)   echo "Before you reboot, prove it: id, getent, chage -l, and log in as that user (su - name)" ;;
    deploy)  echo "Before you reboot, prove it: systemctl is-enabled, systemctl list-timers, crontab -l -u name" ;;
  esac
}

# A practice repository from an earlier exercise must not stop a later one when it cannot be reached.
dnf() { command dnf --setopt='*.skip_if_unavailable=True' "$@"; }
