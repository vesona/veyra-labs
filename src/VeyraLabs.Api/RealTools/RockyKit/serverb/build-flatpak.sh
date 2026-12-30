#!/bin/bash
# Three tiny applications and the runtime they name, published as a Flatpak repository.
# They install and remove like real ones; they are not meant to be run.
set -e
repo=/srv/practice/flatpak
work=$(mktemp -d)
rm -rf "$repo"; mkdir -p "$repo" "$work/runtime/files" "$work/runtime/usr"
printf '[Runtime]\nname=org.example.Platform\nruntime=org.example.Platform/x86_64/1\nsdk=org.example.Platform/x86_64/1\n' > "$work/runtime/metadata"
flatpak build-export --disable-sandbox --runtime "$repo" "$work/runtime" 1 >/dev/null
for app in Calculator Notes Timer; do
  mkdir -p "$work/$app/files/bin" "$work/$app/export"
  printf '#!/bin/sh\necho %s\n' $app > "$work/$app/files/bin/$app"
  chmod +x "$work/$app/files/bin/$app"
  printf '[Application]\nname=org.example.%s\nruntime=org.example.Platform/x86_64/1\nsdk=org.example.Platform/x86_64/1\ncommand=%s\n' $app $app > "$work/$app/metadata"
  flatpak build-export --disable-sandbox "$repo" "$work/$app" stable >/dev/null
done
printf '[Flatpak Repo]\nTitle=Lab Apps\nUrl=http://serverb:8800/flatpak\nComment=Apps published by the lab\n' > "$repo/lab.flatpakrepo"
rm -rf "$work"
