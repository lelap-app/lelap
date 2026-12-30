---
'@lelap/sdk': patch
---

`splitAuthors` and `titleKey` read long text, such as a tag with a very long gap, in time that grows with its length. A title with a wide gap inside an edition note, such as `A  Novel`, now loses the note too.
