// T036 / FR-010–FR-013. All repo text is rendered as plain text (R14).
import type { Card, Sighting, Source, StarGain } from '@repo-digest/domain';
import { CoinIcon, ExternalIcon, SparkleIcon } from './Icons';
import { QuestRank } from './QuestRank';

const SOURCE_LABEL: Record<Source, string> = {
  'github-trending': 'GitHub Trending',
  trendshift: 'Trendshift',
  'topic-search': 'Topic search',
  'hacker-news': 'Hacker News',
};

function signalText(s: Sighting): string {
  const { kind, value } = s.signal;
  switch (kind) {
    case 'stars-today':
      return `${value} stars today on ${SOURCE_LABEL[s.source]}`;
    case 'rank':
      return `#${value} on ${SOURCE_LABEL[s.source]}`;
    case 'points':
      return `${value} points on ${SOURCE_LABEL[s.source]}`;
    case 'tag':
      return `Topic: ${value}`;
  }
}

/** R10 display rule: gain over 7 d, scaled gain with its basis, or the first source signal when unknown. */
export function gainLabel(
  gain: StarGain,
  sightings: readonly Sighting[],
): string {
  if (gain === null) return sightings[0] ? signalText(sightings[0]) : 'New';
  const sign = gain.value >= 0 ? '+' : '';
  const base = `${sign}${gain.value.toLocaleString()} stars / 7 d`;
  return gain.basisDays === 7 ? base : `${base} (from ${gain.basisDays} d)`;
}

export function SwipeCard({ card }: { card: Card }) {
  const { repo } = card;
  return (
    <article className="card">
      <div className="card-head">
        {card.isWildcard ? (
          <span className="badge wildcard">
            <SparkleIcon />
            Wildcard
          </span>
        ) : (
          <span className="card-kind">Guild request</span>
        )}
        <QuestRank gain={card.gain} />
      </div>
      <h2 className="card-title">{repo.nameWithOwner}</h2>
      <p className="card-summary">{card.summary}</p>
      <p className="card-gain">
        <CoinIcon />
        <span>
          <span className="card-gain-label">Bounty </span>
          {gainLabel(card.gain, card.sightings)}
        </span>
      </p>
      <ul className="chips" aria-label="Spotted on">
        {card.sightings.map((s) => (
          <li key={s.source} className="chip source">
            {SOURCE_LABEL[s.source]}
          </li>
        ))}
      </ul>
      {card.matchedTags.length === 0 && (
        <p className="card-offtag">Doesn't match your tags</p>
      )}
      {card.matchedTags.length > 0 && (
        <ul className="chips" aria-label="Matches your tags">
          {card.matchedTags.map((tag) => (
            <li key={tag} className="chip tag">
              {tag}
            </li>
          ))}
        </ul>
      )}
      <a
        className="card-link"
        href={`https://github.com/${repo.nameWithOwner}`}
        target="_blank"
        rel="noreferrer noopener"
      >
        Open on GitHub
        <ExternalIcon />
      </a>
    </article>
  );
}
