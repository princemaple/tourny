import {computed, inject, Injectable, signal} from '@angular/core';

import {clashes} from '../../../shared/schedule';
import {placesThrough, samePlace, settle} from '../../../shared/standings';
import type {Match, Place, Side, Stage, Tournament} from '../../../shared/types';
import {Api} from '../api';
import {I18n} from '../i18n/i18n';

/** The tournament on screen. Provided per page. */
@Injectable()
export class TournamentStore {
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  readonly #api = inject(Api);
  readonly tournament = signal<Tournament | null>(null);
  readonly error = signal<string | null>(null);

  readonly names = computed(
    () => new Map(this.tournament()?.participants.map(p => [p.id, p.name])),
  );
  readonly venues = computed(() => new Map(this.tournament()?.venues.map(v => [v.id, v.name])));
  readonly matches = computed(() => this.tournament()?.stages.flatMap(s => s.matches) ?? []);
  readonly clashes = computed(() => clashes(this.matches()));
  readonly #finished = computed(() => settle(this.tournament()?.stages ?? []).finished);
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

  /** Where a place comes from, such as "1st in Group A", and who took it once that is known. */
  place(p: Place): {origin: string; name: string | undefined} {
    const from = this.tournament()!.stages.find(s => s.groups.some(g => g.id === p.groupId));
    const group = from?.groups.find(g => g.id === p.groupId);
    if (!from || !group) return {origin: this.t('place.gone'), name: undefined};
    const rank = this.i18n.ordinal(p.rank);
    const origin =
      from.groups.length > 1
        ? this.t('place.group', {rank, group: group.name})
        : this.t('place.stage', {rank, stage: from.name});
    const id = this.#finished().get(p.groupId)?.[p.rank - 1];
    return {origin, name: id && this.names().get(id)};
  }

  /** How the places used in a stage differ from those that go through from the stage before. */
  placeChanges(stage: Stage): {missing: Place[]; extra: Place[]} {
    const stages = this.tournament()!.stages;
    const previous = stages[stages.findIndex(s => s.id === stage.id) - 1];
    const direct = stage.groups.some(g => !g.places.length && g.participantIds.length);
    if (!stage.groups.length || (previous && direct)) return {missing: [], extra: []};
    const used = stage.groups.flatMap(g => g.places);
    const through = previous ? placesThrough(previous) : [];
    return {
      missing: through.filter(p => !used.some(u => samePlace(u, p))),
      extra: used.filter(u => !through.some(p => samePlace(u, p))),
    };
  }

  /** The participant in a slot, or where they will come from. */
  slot(m: Match, side: Side, siblings: Match[]): {name: string; known: boolean} {
    const id = m[side];
    if (id) return {name: this.names().get(id) ?? this.t('match.unknown'), known: true};
    const feed = side === 'left' ? m.leftFeed : m.rightFeed;
    if (feed && !('matchId' in feed)) return {name: this.place(feed).origin, known: false};
    const source = feed && siblings.find(s => s.id === feed.matchId);
    if (!source) return {name: this.t('match.undecided'), known: false};
    const key = feed.take === 'winner' ? 'match.winnerOf' : 'match.loserOf';
    return {name: this.t(key, {n: source.seq}), known: false};
  }
}
