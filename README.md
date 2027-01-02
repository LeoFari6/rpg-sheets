<p align="center">
  <img src="icons/logo.png" width="96" alt="">
</p>

<h1 align="center">RPG Sheets</h1>

<p align="center">
  <b>English</b> · <a href="README.it.md">Italiano</a>
</p>

<p align="center">
  Character sheets for <b>D&D 5th edition</b>, <b>D&D 5.5 (2024)</b> and <b>Cyberpunk RED</b>, made for the gaming table.<br>
  Free, open source, no account, works offline. Your data never leaves your device.
</p>

<p align="center">
  <a href="https://leofari6.github.io/rpg-sheets/"><b>▶ Try it now</b></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/LeoFari6/rpg-sheets/issues">Report a problem or suggest an idea</a>
</p>

<p align="center">
  <img src="docs/images/en/dnd-play.png" width="820" alt="A D&D 5e sheet: class, ability scores and the values you use in play">
</p>

---

## What it is

An app to keep your character sheets on your phone, tablet or computer.
You roll real dice: the app keeps your sheet tidy and always at hand. It's free and
doesn't ask you to create an account. It works offline too.

- **No sign-up, no server**: it runs entirely in your browser.
- **Works offline** after the first visit, and can be installed like an app.
- **Private**: characters, images and audio stay on your device.
- **You stay in control**: values are filled in for you, but you can always type your own.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/images/en/home.png" alt="Home with the characters, the PDF section and the available sheets"></td>
    <td width="50%"><img src="docs/images/en/dnd-spells.png" alt="Spells tab with slots and the spell list by level"></td>
  </tr>
  <tr>
    <td align="center"><sub>Home: characters, PDF rulebooks and sheets</sub></td>
    <td align="center"><sub>Spells: slots, spellcasting values and spells by level</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/en/dnd-equipment.png" alt="Equipment tab with notes, attunement, quantity and weight of each item"></td>
    <td><img src="docs/images/en/cyberpunk-sheet.png" alt="A Cyberpunk RED sheet in the dark theme: role and stats"></td>
  </tr>
  <tr>
    <td align="center"><sub>Equipment: notes, attunement, quantity and weight at a glance</sub></td>
    <td align="center"><sub>Cyberpunk RED, in the dark theme</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/images/en/mobile.png" width="240" alt="The D&D sheet on a phone, in the dark theme"></td>
    <td align="center"><img src="docs/images/en/mobile-equipment.png" width="240" alt="Equipment on a phone, in the dark theme"></td>
  </tr>
  <tr>
    <td align="center"><sub>On the phone: the sheet</sub></td>
    <td align="center"><sub>On the phone: equipment</sub></td>
  </tr>
</table>

## What you can do

- **Full sheets**: abilities, skills, combat, inventory, spells, features, backstory
  and notes. Values are calculated automatically, but you can always type them in yourself.
- **At the table**: HP with temporary hit points (drag the bar or use + and −), conditions
  from a menu (rulebook, ready-made, favorites or your own, with duration and stat changes)
  that can turn on by themselves when you use a feature, concentration with a saving throw reminder, spell slots used up when you cast a spell,
  short and long rests and an Undo button.
- **Resources and actions**: spell slots, feature uses, spells and attacks you can use
  this turn, all in one place. Tap one to jump to it in the sheet.
- **Linked attacks and spells**: if a spell is also an attack, casting it takes you
  straight to the dice to roll.
- **Formulas**: write `1d8 + @for_mod` in the damage field and the value stays up to date.
  There's a guide in the settings.
- **Attacks, equipment and spells**: compact rows that open with a tap. In D&D the carried weight adds up
  by itself, coins included if you like.
- **Quick to use**: search the sheet by name.
- **Levels**: level up or down with a summary of what changes. Multiclassing is supported too.
- **Units**: in D&D each character can use meters and kilograms or feet and pounds.
- **Game notes**: notes, session journal, images, tables and audio files.
- **Manuals and PDFs**: upload rulebooks, house rules or maps and read them at the table. On wide
  screens you can read two pages at a time, like a book. A sidebar shows small page previews, text can be selected and copied, and heavy files can be compressed.
- **Personal lists**: your own spells and conditions, available to every character.
- **Floating window** (computer, Chrome or Edge): a compact sheet that stays on top of
  other windows, handy next to an online map. PDFs can be opened this way too.
- **Make it yours**: a portrait, a color and a background (even your own image) for each
  character.
- **The way you like it**: light or dark theme, English or Italian, and three looks:
  *Printed*, like a paper sheet, *Modern*, with rounded corners and neutral grays, and
  *Minimal*, light and clean for phones and older devices.
- **Example character**: on first use you can try one already filled in,
  to edit or delete whenever you want
- **Backup**: export and import characters as a file (one at a time or all together),
  move them to another device, or print them to PDF.

After the first visit it works offline (the PDF reader and English texts are
downloaded the first time you use them). Updates arrive automatically the next time
you open it with an internet connection.

## Install it as an app

Open the [link](https://leofari6.github.io/rpg-sheets/), then:

- **iPhone / iPad (Safari)**: Share → *Add to Home Screen*.
- **Android (Chrome)**: menu ⋮ → *Install app* (or *Add to Home screen*).
- **Computer (Chrome or Edge)**: the install icon at the right of the address bar.

## Your data

Characters, images and audio stay **only on your device**, saved in the browser:
they are never sent anywhere. To move them to another device or keep a copy,
use **Export** (or the full backup in the home settings), then **Import** on the
other device.

## Run it locally

It's a static site in plain JavaScript: no build step, no dependencies.

```bash
npm start   # serves the folder on http://localhost:8080
npm test    # runs the tests (Node 20 or later)
```

## Contributing

Ideas, bug reports and pull requests are welcome: open an
[issue](https://github.com/LeoFari6/rpg-sheets/issues) describing what happened or
what you would like. When reporting a bug, say which sheet, device and browser you
were using.

## Credits

The condition and tab icons come from [game-icons.net](https://game-icons.net)
(by Lorc, Delapouite, Skoll, Willdabeast and others), under the
[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) license. They were turned
into transparent silhouettes and recolored. The full list is in
[icons/condizioni/CREDITI](icons/condizioni/CREDITI) and in the app (home settings → Credits).

PDFs are displayed with [PDF.js](https://mozilla.github.io/pdf.js/) by Mozilla
(Apache 2.0 license, see [vendor/pdfjs](vendor/pdfjs)).

## Legal

Privacy: no accounts, cookies, analytics or tracking; data stays in the browser of whoever
uses the app. The site is hosted on GitHub Pages, which logs visitors' IP addresses under its
own privacy statement. The same notes are in the app: home settings → Legal notes and privacy.

The app doesn't copy text from the rulebooks: conditions are rewritten summaries and spells are added by hand or from your own
file. Dungeons & Dragons is a trademark of Wizards of the Coast; Cyberpunk RED is a
trademark of R. Talsorian Games. This project is not affiliated with or endorsed by them.

Notices required by the publishers:

> RPG Sheets is unofficial content provided under the Homebrew Content Policy of R. Talsorian Games and is not approved or endorsed by RTG. This content references materials that are the property of R. Talsorian Games and its licensees.
>
> This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC and available at <https://dnd.wizards.com/resources/systems-reference-document>. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at <https://creativecommons.org/licenses/by/4.0/legalcode>.
>
> This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at <https://www.dndbeyond.com/srd>. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at <https://creativecommons.org/licenses/by/4.0/legalcode>.

License: [MIT](LICENSE).
