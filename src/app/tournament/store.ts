import {computed, inject, Injectable, signal} from '@angular/core';

import {clashes} from '../../../shared/schedule';
import type {Feed, Match, Side, Tournament} from '../../../shared/types';
import {Api} from '../api';

/** The tournament on screen. Provided per page. */
@Injectable()
export class TournamentStore {
  readonly #api = inject(Api);
  readonly tournament = signal<Tournament | null>(null);
  readonly error = signal<string | null>(null);

  readonly names = computed(
    () => new Map(this.tournament()?.participants.map(p => [p.id, p.name])),
  );
  readonly venues = computed(() => new Map(this.tournament()?.venues.map(v => [v.id, v.name])));
  readonly matches = computed(() => this.tournament()?.stages.flatMap(s => s.matches) ?? []);
  readonly clashes = computed(() => clashes(this.matches()));
  readonly canEdit = computed(() => this.tournament()?.isOwner ?? false);

  async load(id: string) {
    try {
      this.tournament.set(await this.#api.get<Tournament>(`/tournaments/${id}`));
      this.error.set(null);
    } catch (e) {
      // Keep showing what we have when a background refresh fails.
      if (this.tournament()?.id !== id) this.error.set((e as Error).message);
    }
  }

  /** `path` is relative to the tournament. Resolves to false when nothing changed. */
  async change(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<boolean> {
    const id = this.tournament()!.id;
    const next = await this.#api.change<Tournament>(method, `/tournaments/${id}/${path}`, body);
    if (next) this.tournament.set(next);
    return !!next;
  }

  /** The participant in a slot, or where they will come from. */
  slot(m: Match, side: Side, siblings: Match[]): {name: string; known: boolean} {
    const id = m[side];
    if (id) return {name: this.names().get(id) ?? 'Unknown', known: true};
    const feed: Feed | null = side === 'left' ? m.leftFeed : m.rightFeed;
    const source = feed && siblings.find(s => s.id === feed.matchId);
    if (!source) return {name: 'To be decided', known: false};
    return {name: `${feed.take === 'winner' ? 'Winner' : 'Loser'} of ${source.seq}`, known: false};
  }
}
