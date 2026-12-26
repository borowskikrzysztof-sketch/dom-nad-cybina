#!/usr/bin/env bash
# Pomniejszone zrzuty ekranu w logu CI (base64), żeby dało się je obejrzeć bez pobierania artefaktów.
command -v sips >/dev/null || command -v convert >/dev/null || { sudo apt-get update -qq; sudo apt-get install -y -qq imagemagick; } >/dev/null 2>&1
for f in shots/*.png; do [ -s "$f" ] || continue
  if command -v sips >/dev/null; then sips -Z 700 -s format jpeg -s formatOptions 55 "$f" --out /tmp/i.jpg >/dev/null 2>&1; else convert "$f" -resize x700 -quality 55 /tmp/i.jpg; fi
  echo "IMG $(basename "$f") $(base64 < /tmp/i.jpg | tr -d '\n')"
done
