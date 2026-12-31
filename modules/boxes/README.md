# @lelap/boxes

Every text box, as React Native makes it, but TalkBack isn't told of a change when the words are the
same after it as before. React Native 0.89 sets a box's text again after each letter
(`ReactEditText.maybeSetText`), and TalkBack said “Fish replaced Fish” after the “h”. The text, the
cursor and the keyboard are left alone.

Android only, no permissions, nothing stored and nothing to call. `apps/app/plugins/withQuietBoxes.js` puts it before React
Native's own box in `MainApplication`. From Manja's `modules/manja-box`; when React Native stops
setting the same text again, take both away.

Try it with TalkBack on an emulator: write in a box and listen, or read `Speaking fragment` in the log
after `adb shell setprop log.tag.talkback VERBOSE`.
