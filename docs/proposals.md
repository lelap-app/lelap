# Proposals

Ideas nobody has said yes to yet. Each says where it came from and why; none is planned. When the
maintainer says yes, it becomes a milestone file (`status: planned`) and leaves this list in the
same pull request; when the maintainer says no, it moves to Turned down with the reason, so it
isn't raised again without a new one.

Work that only finishes what a milestone started is not an idea: it is a `- [ ] (agent)` or
`- [ ] (you)` item in that milestone's `## Later`.

The format is Sayang Studio's, so the studio's hub reads every app's ideas alike
([repo conventions](https://github.com/sayang-studio/studio/blob/main/playbooks/repo-conventions.md#ideas-and-follow-ups)):
one `### Title` per idea, then `From:` (who or what raised it, and the day), `Size:` (`S`, `M` or
`L`, a guess, optional) and, under Turned down, `Turned down:` (the day and the reason), each on
its own line before the text.

## Open

### Metadata from Google Books

From: M137 (left unused), 2026-11-19
Size: M

Fill missing descriptions, covers, genres and years from the Google Books API in the Catalog
add-on, as the metadata rule in the brief allows. Planned as M137 on 2026-11-19, then set aside the
same day: Google's terms require its mark and a link beside every field and forbid lasting copies
(so no Google fields in downloads or sync), it has no narrators or lengths, and its coverage of
Danish editions is unknown until a key exists. Apple's iTunes Search API is out unless a store link
is shown beside its data. M137 is left unused.

### Wear OS

From: M89 (left unused), 2026-11-17
Size: L

A watch app of its own: a tile, and maybe playing downloads on the watch with the phone away.
Control from the watch already works without one: Wear OS shows the phone's media session, with
play and pause, skips, the sleep timer and volume (`modules/audio/README.md`). Was M89; set aside
on 2026-11-18 until there is a watch to test on.

### Smart AudioBook Player bookmarks

From: [M34](milestones/m34.md) and [M118](milestones/m118.md), 2026-11-17
Size: S

Import that app's bookmarks too; its places already import (M34). Bookmarks are a paid feature there,
so no sample with known places has turned up. The one public sample is a `<root>` of `<bookmark>`
elements, each with `<title/>`, `<description/>`, `<fileName>` and `<filePosition>` (141 for a
preface), and whether `filePosition` is seconds or milliseconds is unknown. The import waits for
someone to send a real `bookmarks.sabp.xml` with places they know.

### Value-for-value payments

From: [M75](milestones/m75.md), 2026-11-18
Size: L

Send the payments Podcasting 2.0's `podcast:value` asks for as the listener plays. A show's page
already says that it takes them, through what and to whom (M111), and sends nothing. Paying would
move money, so it needs a decision on whether Lelap should do that at all before any design.

### Series from Hardcover

From: [M127](milestones/m127.md), 2026-11-20
Size: S

Hardcover's series for listeners who connected Hardcover with their own token, to fill what
Wikidata lacks (Department Q's book 10, years it doesn't have).

### BookWyrm reading status

From: [M130](milestones/m130.md), 2026-11-19
Size: M

Start, finish and stopped reading on the listener's BookWyrm as they play, once BookWyrm ships a
client API with its own sign-in
([issue #785](https://github.com/bookwyrm-social/bookwyrm/issues/785)). Until then the add-on only
shows shelves: no password, no posting of the site's forms.

### BookWyrm covers from search

From: [M130](milestones/m130.md), 2026-11-20
Size: S

On an instance that requires signed GET the shelves come from RSS, which has no covers; matched
books get Open Library's. BookWyrm's `search.json`, allowed there, could give the rest theirs, at
one more request a book.

### More like this

From: Taste 2, 2026-11-19
Size: M

A row on a book's own page of books like it, from its genres, author, narrator and series. Home
already has “Because you finished …” rows (M46); this is the same from any book, before finishing
it. Left of Taste 2 after it was weighed on 2026-11-20.

### I have N hours

From: Taste 2, 2026-11-19
Size: S

Pick books by the time the listener has (a flight, a week of commutes): a length filter that
counts what is left of a started book. Left of Taste 2 after it was weighed on 2026-11-20.

### One meta from several add-ons

From: [M32](milestones/m32.md), 2026-11-17
Size: M

The app takes the meta of the first add-on that answers, so another add-on's meta with
`externalIds.asin` is not enriched by the Catalog, and a second metadata source for the same work
is never used. Merging metas across add-ons would let them add to each other; it changes the
protocol's promise and needs a decision.

### A finished book heard again

From: test round 3 ([M81](milestones/m81.md)), 2026-12-19
Size: S

A book marked as finished keeps that mark when it is played again, so a second listen never shows
in Continue listening, and switching profile and back loads another book. Playing it on for a
minute or so from well before its end could take the mark away, while Stats keeps the first finish.

### Repeat this chapter or book

From: the CPO, 2026-12-22, the hobbies and travel run
Size: S

Play the same chapter, or the whole book, again when it ends, until it is turned off. Lelap has no
repeat of any kind. Listeners asked three other audiobook apps for it: a child's book at bedtime
([Audiobookshelf #609](https://github.com/advplyr/audiobookshelf-app/issues/609), open since 2023),
a chapter to learn by heart ([Voice #1141](https://github.com/PaulWoitaschek/Voice/issues/1141),
closed) and one book on repeat to learn a language
([BookPlayer #807](https://github.com/TortugaPower/BookPlayer/issues/807), closed). Few people
stand behind each request, so it belongs in a menu, not on the player. To settle first: the sleep
timer must still stop it, and a repeated book must not be marked finished again on every round
(“A finished book heard again” above touches the same place).

### Clear finished books from Downloads

From: the CPO, 2026-12-25, the thirteenth run
Size: S

A "Finished" group on the Downloads screen with one button, "Remove these (3.2 GB)". Played podcast
episodes are already removed where auto-download is on; a finished book stays until it is removed by hand.
For people who stream from a server or an add-on and download for the road.

In the Audiobookshelf app the request for automatic removal
([#293](https://github.com/advplyr/audiobookshelf-app/issues/293)) has been open since 2022 with 46 thumbs up,
some of them about podcasts, and a related one
([#774](https://github.com/advplyr/audiobookshelf-app/issues/774)) has 17.
[Absorb](https://github.com/pounat/absorb) removes a book as soon as it is finished, and a listener who fell
asleep near the end lost theirs ([#353](https://github.com/pounat/absorb/issues/353)).

A button and not a switch, because a download can be the only copy left. Leave out of the group:

- a book or part that is gone from its server (`missingSince`), or whose add-on no longer offers it;
- a book another profile is partway through, as downloads are shared;
- a book downloaded or played again after it was finished, since the finished mark stays (M79).

It only ever touches what Lelap downloaded, never the listener's own files. An automatic version, some days
after the end, would be M and can wait until someone asks.

## Turned down

### BookBrainz

From: M129 (left unused), 2026-11-19
Turned down: 2026-11-19. Its API gives a series' books without their positions, and the app takes meta from the first add-on that answers, so a second metadata source for Open Library works would never be used. Worth another look if both change; M129 is left unused.

A BookBrainz add-on for series and editions of Open Library works.

### Separate story and narration ratings

From: Taste 2, 2026-11-19
Turned down: 2026-11-20. A second rating doubles every rating control for a distinction few listeners make.

Rate a book's story and its narration apart, and say “why this pick” beside suggestions.

### Community skins and players

From: roadmap review, 2026-11-17
Turned down: 2026-11-20. Theme files of colours already cover looks, and skins would be a plugin surface to keep stable.

Skins and player layouts shared by the community.

### Following authors and narrators

From: roadmap review, 2026-11-17
Turned down: 2026-11-20. The open catalogs have no reliable new-release data for audiobooks, so the row would be mostly empty.

A row of new books from the authors and narrators a listener follows.

### On-device transcripts for local files

From: roadmap review, 2026-11-17
Turned down: 2026-11-20. A large model and the battery for a feature few would turn on.

Transcribe local books on the phone, for search and the transcript screen.
