import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { CHAT_MAX_LEN, type ChatEntry } from '../../shared/protocol';
import { usePlayerLabel } from './ui';

const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function Line({ m }: { m: ChatEntry }) {
  const label = usePlayerLabel(m.name);
  return (
    <li class="flex items-baseline gap-2 text-sm leading-snug">
      <p class="min-w-0 flex-1 break-words">
        <span class="player-name font-semibold" style={`--pl-h:${label.hue}`}>
          {m.name}
        </span>{' '}
        <span class="text-base-content/90">{m.text}</span>
      </p>
      <time class="shrink-0 text-[0.6875rem] tabular-nums text-base-content/50" dateTime={new Date(m.at).toISOString()}>
        {time(m.at)}
      </time>
    </li>
  );
}

export function ChatCard({ chat, you, onSend, class: cls = '' }: { chat: ChatEntry[]; you: string; onSend: (text: string) => boolean; class?: string }) {
  const [text, setText] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const stick = useRef(true);
  const last = chat[chat.length - 1];

  // Follow new messages unless you scrolled up to read older ones; your own always scrolls down.
  useLayoutEffect(() => {
    const el = list.current;
    if (el && (stick.current || last?.from === you)) el.scrollTop = el.scrollHeight;
  }, [last?.at, last?.from]);

  const submit = (e: Event) => {
    e.preventDefault();
    const v = text.trim();
    if (v && onSend(v)) setText('');
  };

  return (
    <section class={`card bg-base-100 shadow-surface ${cls}`}>
      <div class="card-body min-h-0 gap-2 p-4">
        <h2 class="type-wide text-lg">Chat</h2>
        <ul
          ref={list}
          class="-mx-1 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-1"
          aria-live="polite"
          aria-label="Chat messages"
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
          }}
        >
          {/* pushes few messages down to the input, like any chat */}
          <li aria-hidden="true" class="mt-auto" />
          {chat.length === 0 && <li class="mx-auto mb-auto text-xs text-base-content/50">No messages yet</li>}
          {chat.map((m) => (
            <Line key={`${m.at}-${m.from}`} m={m} />
          ))}
        </ul>
        <form onSubmit={submit}>
          <input
            class="input input-sm w-full"
            placeholder="Message"
            aria-label="Chat message"
            maxLength={CHAT_MAX_LEN}
            value={text}
            onInput={(e) => setText(e.currentTarget.value)}
          />
        </form>
      </div>
    </section>
  );
}
