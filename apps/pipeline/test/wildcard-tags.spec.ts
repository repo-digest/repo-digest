import {
  isValidWildcard,
  matchTags,
  wildcardToRegExp,
} from '@repo-digest/domain';
import { describe, expect, it } from 'vitest';
import { fetchTopicSearch } from '../src/sources/topic-search.js';
import type { SourceContext } from '../src/sources/types.js';

const repo = (
  topics: string[],
  dependencies: string[] = [],
  primaryLanguage: string | null = null,
) => ({
  topics,
  dependencies,
  primaryLanguage,
});

describe('wildcard tags', () => {
  it('matches topics, languages and dependency scopes by pattern', () => {
    expect(matchTags(repo(['nestjs-graphql']), ['nest*'])).toEqual(['nest*']);
    expect(matchTags(repo(['ai-agents']), ['*-agents', '*agent'])).toEqual([
      '*-agents',
    ]);
    expect(matchTags(repo([], ['@nestjs/core']), ['nest*'])).toEqual(['nest*']);
    expect(matchTags(repo([], [], 'TypeScript'), ['type*'])).toEqual(['type*']);
    expect(matchTags(repo(['react']), ['nest*'])).toEqual([]);
  });

  it('anchors the pattern and escapes regex characters', () => {
    expect(wildcardToRegExp('c++*').test('c++20')).toBe(true);
    expect(wildcardToRegExp('c++*').test('ccc')).toBe(false);
    expect(wildcardToRegExp('react*').test('preact')).toBe(false);
  });

  it('rejects patterns with too little literal text', () => {
    expect(isValidWildcard('*')).toBe(false);
    expect(isValidWildcard('a*')).toBe(false);
    expect(isValidWildcard('ne*')).toBe(true);
  });

  it('topic search expands a wildcard to real matching topics, capped at three', async () => {
    const searches: string[] = [];
    const ctx = {
      today: '2026-12-13',
      tags: ['nest*', 'react'],
      github: {
        searchTopics: () =>
          Promise.resolve([
            'nestjs',
            'unrelated',
            'nest-a',
            'nest-b',
            'nest-c',
          ]),
        searchRepos: (q: string) => {
          searches.push(q.split(' ')[0] ?? '');
          return Promise.resolve([]);
        },
      },
    } as unknown as SourceContext;
    await fetchTopicSearch(ctx);
    expect(searches).toEqual([
      'topic:nestjs',
      'topic:nest-a',
      'topic:nest-b',
      'topic:react',
    ]);
  });
});
