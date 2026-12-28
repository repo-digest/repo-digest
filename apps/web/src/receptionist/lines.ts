// What the guild receptionist says in each situation. Rule-based: every line is written here,
// and which variant she picks comes from a seeded RNG (see store.ts), never Math.random().
//
// Lines never repeat text the screens show (e.g. "All done for today."), tag names or repo names, so
// they can't be mistaken for page content, by people or by text queries in tests.
import type { Card } from '@repo-digest/domain';
import { questRank } from '../components/QuestRank';

export type Mood = 'smile' | 'happy' | 'surprised' | 'worried' | 'wink';

export interface Line {
  text: string;
  mood: Mood;
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

function timeOfDay(hour: number): string {
  if (hour < 5) return 'You’re up late';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** A remark about the quest at the top of the board, for notable ones only. */
export function teaser(card: Card | undefined): Line | null {
  if (!card) return null;
  if (card.isWildcard)
    return {
      text: 'Ooh, the next one is a wildcard from outside your charter. Feeling adventurous?',
      mood: 'wink',
    };
  const rank = questRank(card.gain);
  if (rank === 'S')
    return {
      text: 'Oh! The next posting is S-rank. The whole hall has been whispering about it!',
      mood: 'surprised',
    };
  if (rank === 'A')
    return {
      text: 'The next one is A-rank. Not for the faint of heart, but the bounty is generous.',
      mood: 'happy',
    };
  return null;
}

/** Two remarks become one line; the more expressive mood wins. */
function join(first: Line, second: Line | null): Line {
  return second
    ? { text: `${first.text} ${second.text}`, mood: second.mood }
    : first;
}

export const lines = {
  greet(left: number, isToday: boolean, top: Card | undefined, hour: number) {
    const hello = timeOfDay(hour);
    const base: Line[] = isToday
      ? [
          {
            text: `${hello}, adventurer! ${plural(left, 'quest is', 'quests are')} posted on the board.`,
            mood: 'happy',
          },
          {
            text: `${hello}! Fresh postings, ${left} of them, still warm from the printing press.`,
            mood: 'smile',
          },
        ]
      : [
          {
            text: `${hello}! Today’s courier is late, so these are yesterday’s ${plural(left, 'posting', 'postings')}.`,
            mood: 'worried',
          },
        ];
    return base.map((l) => join(l, teaser(top)));
  },
  boardEmpty(hasMore: boolean): Line[] {
    return hasMore
      ? [
          {
            text: 'Board cleared, nicely done! I can fetch more postings from the back room if you like.',
            mood: 'happy',
          },
        ]
      : [
          {
            text: 'That’s every posting for today. Come back tomorrow and I’ll have new ones pinned up.',
            mood: 'happy',
          },
          {
            text: 'The board is bare! Go rest those boots, adventurer. New postings arrive at dawn.',
            mood: 'wink',
          },
        ];
  },
  noDigest(): Line[] {
    return [
      {
        text: 'The courier hasn’t arrived yet. The first postings come in around dawn, Singapore time.',
        mood: 'worried',
      },
    ];
  },
  chose(
    choice: 'save' | 'skip',
    next: Card | undefined,
    hasMore: boolean,
  ): Line[] {
    const reactions: Line[] =
      choice === 'save'
        ? [
            { text: 'Filed in your treasure ledger!', mood: 'happy' },
            {
              text: 'Good eye. I’ll keep that one safe for you.',
              mood: 'smile',
            },
            { text: 'Stamped and saved!', mood: 'happy' },
          ]
        : [
            { text: 'Passing on that one? Noted.', mood: 'smile' },
            { text: 'Not every quest is worth the boots.', mood: 'wink' },
            { text: 'Back on the pile it goes.', mood: 'smile' },
          ];
    if (!next)
      return reactions.map((r) =>
        join(r, lines.boardEmpty(hasMore)[0] ?? null),
      );
    return reactions.map((r) => join(r, teaser(next)));
  },
  undo(): Line[] {
    return [
      { text: 'Changed your mind? I un-stamped it for you.', mood: 'wink' },
      { text: 'No harm done, it’s back on the board.', mood: 'smile' },
    ];
  },
  more(count: number): Line[] {
    return [
      {
        text: `I found ${plural(count, 'more posting', 'more postings')} in the back room. Happy hunting!`,
        mood: 'happy',
      },
    ];
  },
  saved(total: number, unreviewed: number): Line[] {
    if (total === 0)
      return [
        {
          text: 'Your ledger is empty. Save a quest from the board and I’ll record it here.',
          mood: 'smile',
        },
      ];
    if (unreviewed === 0)
      return [
        {
          text: 'Every treasure in your ledger has been appraised. Impeccable bookkeeping!',
          mood: 'happy',
        },
      ];
    return [
      {
        text: `${plural(unreviewed, 'treasure still needs', 'treasures still need')} appraising. Copy them for the scholars when you’re ready.`,
        mood: 'smile',
      },
      {
        text: `Your ledger holds ${plural(total, 'treasure', 'treasures')}, and ${unreviewed} awaiting appraisal.`,
        mood: 'smile',
      },
    ];
  },
  lessons(total: number, open: number): Line[] {
    if (total === 0)
      return [
        {
          text: 'No field notes yet. The scholars write some down whenever they appraise a treasure.',
          mood: 'smile',
        },
      ];
    if (open === 0)
      return [
        {
          text: 'Every field note has been put to the test. The scholars are impressed!',
          mood: 'happy',
        },
      ];
    return [
      {
        text: `${plural(open, 'field note is', 'field notes are')} still hearsay. Pick a few and put them to the test.`,
        mood: 'smile',
      },
      {
        text: 'Wisdom from other halls is only a rumor until it works in ours.',
        mood: 'wink',
      },
    ];
  },
  tags(count: number): Line[] {
    return [
      {
        text: `Your charter lists ${plural(count, 'calling', 'callings')}. I sort the board by them every dawn.`,
        mood: 'smile',
      },
      {
        text: 'Add a calling and tomorrow’s board will reflect it. Remove one and I’ll stop posting it.',
        mood: 'smile',
      },
    ];
  },
  setupToken(expired: boolean): Line[] {
    return expired
      ? [
          {
            text: 'Your guild seal has expired. Present a new one and I’ll restore your records, nothing is lost.',
            mood: 'worried',
          },
        ]
      : [
          {
            text: 'Welcome to the Adventurers’ Guild! I just need your guild seal, the token, to register you.',
            mood: 'happy',
          },
        ];
  },
  setupTags(): Line[] {
    return [
      {
        text: 'Seal accepted! Now, what kind of quests call to you? Pick a few topics and I’ll sort the board.',
        mood: 'happy',
      },
    ];
  },
  sync(status: 'offline' | 'error'): Line[] {
    return status === 'offline'
      ? [
          {
            text: 'The roads are closed, we’re offline. I’ll keep your records safe until they open.',
            mood: 'worried',
          },
        ]
      : [
          {
            text: 'The messenger hawk came back empty-handed. I’ll try sending your records again soon.',
            mood: 'worried',
          },
        ];
  },
  poke(): Line[] {
    return [
      { text: 'Yes? Anything I can help you with?', mood: 'smile' },
      { text: 'Hehe, that tickles!', mood: 'happy' },
      { text: 'I’m on duty, you know!', mood: 'wink' },
      { text: 'Eek! Oh, it’s just you.', mood: 'surprised' },
      {
        text: 'Rumor has it the best quests go to those who check in daily.',
        mood: 'wink',
      },
    ];
  },
};
