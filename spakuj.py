# Buduje paczkę ZIP do przekazania innej osobie (Windows 64-bit). Uruchom: python spakuj.py
import json
import os
import subprocess
import zipfile

ROOT = os.path.dirname(os.path.abspath(__file__))
NAME = 'Przegladarka-dostepna'
version = json.load(open(os.path.join(ROOT, 'package.json'), encoding='utf-8'))['version']
target = os.path.join(ROOT, 'dist', f'{NAME}-{version}-windows.zip')

README = """Przegladarka dostepna

1. Rozpakuj CALY folder (prawy przycisk na pliku ZIP, "Wyodrebnij wszystkie").
2. Kliknij dwukrotnie Uruchom.bat.

Windows moze ostrzec, ze program pochodzi od nieznanego wydawcy (nie ma podpisu cyfrowego).
Uruchom go tylko, jesli ufasz osobie, od ktorej go masz.
Jezyk (polski lub angielski) zmienisz w panelu po prawej.

--- English ---

1. Extract the WHOLE folder (right-click the ZIP, "Extract All").
2. Double-click Uruchom.bat.

Windows may warn that the publisher is unknown (the program is not digitally signed).
Run it only if you trust the person who gave it to you.
The language (English or Polish) can be changed in the panel on the right.
"""

# Tylko biblioteki potrzebne do działania, bez narzędzi programistycznych.
listed = subprocess.run('npm ls --omit=dev --all --parseable', cwd=ROOT, shell=True,
                        capture_output=True, text=True, check=True).stdout.split('\n')
modules = [os.path.relpath(p, ROOT) for p in listed if p and os.path.abspath(p) != ROOT]
items = ['main.js', 'preload.js', 'package.json', 'Uruchom.bat', 'README.md', 'README.en.md', 'lib', 'ui', 'runtime'] + modules

os.makedirs(os.path.dirname(target), exist_ok=True)
with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
    added = set()
    for item in items:
        path = os.path.join(ROOT, item)
        files = [path] if os.path.isfile(path) else [os.path.join(d, f) for d, _, names in os.walk(path) for f in names]
        for file in files:
            if file not in added:
                added.add(file)
                archive.write(file, os.path.join(NAME, os.path.relpath(file, ROOT)))
    archive.writestr(f'{NAME}/CZYTAJ.txt', README.replace('\n', '\r\n'))

print(f'{target}\n{os.path.getsize(target) / 1024 / 1024:.0f} MB, plików: {len(added) + 1}')
