import { useEffect, useEffectEvent, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { api } from './api';

export default function TerminalView({ sessionId, onExit, notify }) {
  const container = useRef(null);
  const reportExit = useEffectEvent(onExit);
  const reportError = useEffectEvent(notify);
  useEffect(() => {
    const terminal = new Terminal({
      fontFamily: 'JetBrains Mono, Consolas, monospace',
      fontSize: 13,
      cursorBlink: true,
      theme: {
        background: '#262626',
        foreground: '#ececec',
        cursor: '#d5d5d5',
      },
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(container.current);
    const controller = new AbortController();
    const endpoint = 'terminal/' + sessionId + '/';
    const request = (action, options) =>
      api(endpoint + action, { ...options, signal: controller.signal });
    let writes = Promise.resolve();
    const send = terminal.onData((data) => {
      writes = writes
        .then(() =>
          request('input', {
            method: 'POST',
            raw: true,
            body: new TextEncoder().encode(data),
          }),
        )
        .catch((error) => {
          if (!controller.signal.aborted) reportError(error.message);
        });
    });
    let lastSize;
    const resize = () => {
      fit.fit();
      const size = `${terminal.cols}:${terminal.rows}`;
      if (size === lastSize) return;
      lastSize = size;
      request('size', {
        method: 'POST',
        body: { rows: terminal.rows, cols: terminal.cols },
      }).catch(() => {});
    };
    const observer = new ResizeObserver(resize);
    resize();
    observer.observe(container.current);
    terminal.focus();
    (async () => {
      let offset = 0;
      try {
        while (!controller.signal.aborted) {
          const output = await request('output?offset=' + offset);
          offset = output.offset;
          if (output.data)
            terminal.write(
              Uint8Array.from(atob(output.data), (character) =>
                character.charCodeAt(0),
              ),
            );
          if (output.code !== null) {
            terminal.writeln(
              '\r\n\x1b[90m[会话已退出 · ' + output.code + ']\x1b[0m',
            );
            reportExit(sessionId);
            break;
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) reportError(error.message);
      }
    })();
    return () => {
      controller.abort();
      observer.disconnect();
      send.dispose();
      terminal.dispose();
    };
  }, [sessionId]);
  return <div className="terminal-mount" ref={container} />;
}
