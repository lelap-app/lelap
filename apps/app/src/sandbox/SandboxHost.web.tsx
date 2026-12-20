// The hidden frame that runs in-app add-ons on the web; mounted once at the root.
import { createElement, useEffect, useRef, useSyncExternalStore } from 'react';

import { attachSandbox, type Box, currentBoxes, sandboxMessage, subscribeBoxes } from './index';
import { webSandboxPage } from './page';

// Web: one hidden iframe per running in-app add-on, sandboxed to scripts only, so it has its own
// opaque origin: no cookies, storage or access to the app's page. The frame inherits the app's
// content policy, so its page is the same for every add-on and the code goes in as a message.

function Sandbox({ box }: { box: Box }) {
  const ref = useRef<HTMLIFrameElement | null>(null);
  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    attachSandbox(box.key, (message) => frame.contentWindow?.postMessage(message, '*'));
    const onMessage = (event: MessageEvent) => {
      if (event.source === frame.contentWindow && typeof event.data === 'string') {
        sandboxMessage(box.key, event.data);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [box.key]);
  return createElement('iframe', {
    ref,
    sandbox: 'allow-scripts',
    srcDoc: webSandboxPage,
    onLoad: () => ref.current?.contentWindow?.postMessage(box.code, '*'),
    title: 'Add-on sandbox',
    'aria-hidden': true,
    style: {
      position: 'absolute',
      width: 1,
      height: 1,
      border: 0,
      opacity: 0,
      // layout: ltr; off screen and never seen, in either direction.
      left: -10,
      top: -10,
    },
  });
}

/** Mounted once at the root; invisible. */
export function SandboxHost() {
  const boxes = useSyncExternalStore(subscribeBoxes, currentBoxes, currentBoxes);
  return createElement(
    'div',
    { style: { display: 'contents' } },
    boxes.map((box) => createElement(Sandbox, { key: box.key, box })),
  );
}
