// T037 / FR-014, FR-015: drag right to save, left to skip; buttons for the same; one-level undo.
import { useState } from 'react';
import { MotionConfig, motion, type PanInfo } from 'motion/react';
import type { Card } from '@repo-digest/domain';
import { recordSwipe, undoSwipe, type SwipeChoice } from '../data/actions';
import { SaveIcon, SkipIcon, TankardIcon, UndoIcon } from './Icons';
import { SwipeCard } from './SwipeCard';
import { lines } from '../receptionist/lines';
import { say } from '../receptionist/store';

const DISTANCE = 110;
const VELOCITY = 600;

export function CardStack({
  cards,
  moreLabel,
  onMore,
}: {
  cards: readonly Card[];
  /** Label for revealing today's next extra cards (FR-005b); null hides the button. */
  moreLabel: string | null;
  onMore: () => void;
}) {
  const [last, setLast] = useState<{
    repoId: number;
    choice: SwipeChoice;
  } | null>(null);
  const top = cards[0];

  const choose = (card: Card, choice: SwipeChoice) => {
    recordSwipe(card, choice);
    setLast({ repoId: card.repo.id, choice });
    say(lines.chose(choice, cards[1], moreLabel !== null));
  };

  const onDragEnd = (card: Card, info: PanInfo) => {
    if (info.offset.x > DISTANCE || info.velocity.x > VELOCITY)
      choose(card, 'save');
    else if (info.offset.x < -DISTANCE || info.velocity.x < -VELOCITY)
      choose(card, 'skip');
  };

  return (
    <MotionConfig reducedMotion="user">
      <section className="stack">
        {top ? (
          <>
            <p className="stack-count">{cards.length} left</p>
            <motion.div
              key={top.repo.id}
              className="stack-top"
              drag="x"
              dragSnapToOrigin
              whileDrag={{ scale: 1.02 }}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              onDragEnd={(_, info) => onDragEnd(top, info)}
            >
              <SwipeCard card={top} />
            </motion.div>
            <div className="actions">
              <button
                type="button"
                className="btn skip"
                onClick={() => choose(top, 'skip')}
              >
                <SkipIcon />
                Skip
              </button>
              <button
                type="button"
                className="btn save"
                onClick={() => choose(top, 'save')}
              >
                <SaveIcon />
                Save
              </button>
            </div>
          </>
        ) : (
          <div className="stack-done">
            <TankardIcon />
            <p className="empty">All done for today.</p>
            <p className="stack-done-note">
              The quest board is clear. Rest at the tavern until the next
              posting.
            </p>
            {moreLabel && (
              <button type="button" className="btn more" onClick={onMore}>
                {moreLabel}
              </button>
            )}
          </div>
        )}
        {last && (
          <button
            type="button"
            className="btn undo"
            onClick={() => {
              undoSwipe(last.repoId, last.choice);
              say(lines.undo());
              setLast(null);
            }}
          >
            <UndoIcon />
            Undo {last.choice}
          </button>
        )}
      </section>
    </MotionConfig>
  );
}
