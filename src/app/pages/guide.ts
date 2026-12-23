import {Component, computed, signal} from '@angular/core';
import {RouterLink} from '@angular/router';

import {Example} from '../guide/example';
import {
  eliminationExample,
  fullExample,
  roundRobinExample,
  upperLowerExample,
} from '../guide/examples';

@Component({
  selector: 'tn-guide',
  imports: [RouterLink, Example],
  styles: `
    section {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      scroll-margin-top: 1rem;
    }
    p,
    ol,
    ul,
    dl {
      max-width: 65ch;
    }
    ol,
    ul {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      padding-left: 1.5rem;
    }
    ol {
      list-style: decimal;
    }
    ul {
      list-style: disc;
    }
    dl {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 0.5rem 1.5rem;
    }
    dt {
      font-weight: 600;
    }
  `,
  template: `
    <div class="flex flex-col gap-14">
      <header class="flex flex-col gap-4">
        <h1>How to run a tournament</h1>
        <p class="text-lg">
          Tourny draws the matches, schedules them, and moves the winners on. You enter the scores.
        </p>
        <nav class="flex flex-wrap gap-x-5 gap-y-2" aria-label="On this page">
          @for (s of contents; track s[0]) {
            <a class="link" routerLink="/guide" [fragment]="s[0]">{{ s[1] }}</a>
          }
        </nav>
      </header>

      <section id="start">
        <h2>First tournament</h2>
        <ol>
          <li>
            Choose <b>New tournament</b>. Give it a name and at least one stage, then
            <b>Create tournament</b>.
          </li>
          <li>
            On the <b>Participants</b> tab, choose <b>Add participants</b> and enter one name per
            line, strongest first. That order is the seeding.
          </li>
          <li>
            Choose <b>Add venue</b> for each court or table, so that matches can be played side by
            side.
          </li>
          <li>
            Open the tab of the first stage. Choose <b>Add group</b> once for each group you want,
            then <b>Fill with all participants</b>. Without groups, everyone goes into one.
          </li>
          <li>Choose <b>Draw matches</b>.</li>
          <li>
            Choose <b>Schedule matches</b>, say when you can play, then <b>Add session</b> and
            <b>Save schedule</b>.
          </li>
          <li>
            Do the same for later stages, using <b>Fill from</b> the stage before. You don't have to
            wait for its results.
          </li>
          <li>Select a match to enter its score.</li>
        </ol>
      </section>

      <section id="words">
        <h2>Words you'll see</h2>
        <dl>
          <dt>Stage</dt>
          <dd>One part of the tournament with its own format, such as groups or finals.</dd>
          <dt>Group</dt>
          <dd>
            Participants who only play each other within a stage. Every group gets its own table or
            bracket.
          </dd>
          <dt>Go through</dt>
          <dd>How many from each group move on to the next stage.</dd>
          <dt>1st in Group A</dt>
          <dd>
            A place in the stage before. It stands in for whoever finishes there, and turns into
            their name once that group is finished.
          </dd>
          <dt>Best of</dt>
          <dd>The most games in a match. In a best of 3, the first to win 2 games wins.</dd>
        </dl>
      </section>

      <section id="round-robin">
        <h2>Round robin</h2>
        <p>
          Everyone in a group plays everyone else once. Choose it when all should get the same
          number of matches, or to sort out who goes through. It grows quickly: 4 participants play
          6 matches, 8 play 28.
        </p>
        <p>
          Equal on wins? The results between those who are tied decide, then the difference in
          games, then in points. With an even best of, a match can end in a draw.
        </p>
        <p><b>Example:</b> 4 players, best of 1, 2 go through.</p>
        <tn-example [tournament]="roundRobin" />
      </section>

      <section id="elimination">
        <h2>Single elimination</h2>
        <p>
          Lose once and you are out. Choose it when time is short: there is always one match fewer
          than there are participants.
        </p>
        <p>
          The best seeds are kept apart until late. If the numbers don't fill the bracket, the top
          seeds start a round later.
        </p>
        <p><b>Example:</b> 6 players, best of 3. Okafor and Reyes skip the first round.</p>
        <tn-example [tournament]="elimination" />
      </section>

      <section id="upper-lower">
        <h2>Upper and lower brackets</h2>
        <p>
          Also called double elimination: you are out after your second loss. Whoever loses in the
          upper bracket drops into the lower one and can still win. It takes about twice as many
          matches as single elimination.
        </p>
        <p>
          The winners of both brackets meet in the grand final. If the upper-bracket winner loses
          it, that is only their first loss, so one more match decides. Otherwise that match shows
          as “Not needed”.
        </p>
        <p><b>Example:</b> 4 players, best of 3.</p>
        <tn-example [tournament]="upperLower" />
      </section>

      <section id="full">
        <h2>Full example: 1v1s, groups of 4, then finals</h2>
        <p>
          The Harbour Open has 16 players, two courts and one weekend. Half are out after a single
          match, the other 8 play in groups, and the best 4 meet in finals with a second chance.
        </p>

        <h3>Set it up</h3>
        <ol>
          <li>
            Create the tournament with three stages:
            <ul class="mt-2">
              <li><b>1v1 openers:</b> Single elimination, best of 3, 1 goes through per group</li>
              <li><b>Groups of 4:</b> Round robin, best of 1, 2 go through per group</li>
              <li><b>Finals:</b> Upper and lower brackets, best of 3, 1 goes through</li>
            </ul>
          </li>
          <li>Add the 16 players, strongest first, and two venues.</li>
          <li>
            In <b>1v1 openers</b>, choose <b>Add group</b> 8 times, then
            <b>Fill with all participants</b>. Two players in each group make one match, and its
            winner goes through. The 1st seed meets the 16th, the 2nd meets the 15th, and so on.
          </li>
          <li>
            In <b>Groups of 4</b>, choose <b>Add group</b> twice, then <b>Fill from 1v1 openers</b>.
          </li>
          <li>In <b>Finals</b>, choose <b>Fill from Groups of 4</b>. One group is made for you.</li>
          <li>
            In each stage, in order, choose <b>Draw matches</b>, then <b>Schedule matches</b>:
            <ul class="mt-2">
              <li>1v1 openers: Saturday from 09:00, 45 minutes each</li>
              <li>Groups of 4: Saturday from 13:00, 30 minutes each</li>
              <li>Finals: Sunday from 10:00, 60 minutes each</li>
            </ul>
          </li>
        </ol>
        <p>
          All 27 matches now have a time and a court, before anyone has played. The last one is only
          played if the grand final calls for it.
        </p>

        <h3>Watch it fill in</h3>
        <p>Pick a moment in the weekend, then look around the stages.</p>
        <div class="flex flex-wrap gap-2" role="group" aria-label="Moment in the tournament">
          @for (label of moments; track label; let i = $index) {
            <button
              type="button"
              class="btn"
              [class.btn-main]="i === moment()"
              [attr.aria-pressed]="i === moment()"
              (click)="goTo(i)"
            >
              {{ label }}
            </button>
          }
        </div>
        <div>
          <div
            class="border-court flex gap-1 overflow-x-auto border-b-4"
            role="group"
            aria-label="Stage"
          >
            @for (s of current().stages; track s.id; let i = $index) {
              <button
                type="button"
                class="font-sign px-4 py-2 text-xl font-semibold whitespace-nowrap -outline-offset-3"
                [class]="i === stage() ? 'bg-court text-white' : 'text-court hover:bg-court-wash'"
                [attr.aria-pressed]="i === stage()"
                (click)="stage.set(i)"
              >
                {{ s.name }}
              </button>
            }
          </div>
          <tn-example class="border-t-0" [tournament]="current()" [index]="stage()" />
        </div>
      </section>

      <section id="running">
        <h2>While you play</h2>
        <dl>
          <dt>Scores</dt>
          <dd>Select a match and choose <b>Enter score</b>. Add a game at a time.</dd>
          <dt>No-shows</dt>
          <dd>In the match, set <b>Not played out</b> to whoever wins by forfeit.</dd>
          <dt>Mistakes</dt>
          <dd>
            Change the score. If that changes who plays a later match that already has a result, you
            are asked before that result is deleted.
          </dd>
          <dt>Delays</dt>
          <dd>
            Change the time in one match, or use <b>Schedule matches</b> to plan the rest again.
            Played matches keep their times. A red match clashes with another one, or starts before
            it is decided who plays.
          </dd>
          <dt>Spectators</dt>
          <dd>
            Choose <b>Share</b> and send the link. Anyone who has it can follow along without
            signing in, and only you can change anything.
          </dd>
          <dt>Spreadsheets</dt>
          <dd>Each stage has <b>Copy for spreadsheet</b> and <b>Download CSV</b>.</dd>
        </dl>
      </section>

      <section id="careful">
        <h2>Changes that clear matches</h2>
        <p>
          These remove the drawn matches and their times. You are asked first only if results would
          be lost.
        </p>
        <ul>
          <li>Changing who is in a group, or their order, clears that whole stage.</li>
          <li>
            Removing a participant clears every stage you put them in, including its other groups.
            If someone drops out midway, enter forfeits instead.
          </li>
          <li>Changing the format of a stage, or drawing it again, clears that stage.</li>
        </ul>
        <p>Renaming, moving matches and changing venues are always safe.</p>
      </section>

      <p><a class="btn btn-main" routerLink="/tournaments/new">New tournament</a></p>
    </div>
  `,
})
export class Guide {
  protected readonly contents = [
    ['start', 'First tournament'],
    ['words', "Words you'll see"],
    ['round-robin', 'Round robin'],
    ['elimination', 'Single elimination'],
    ['upper-lower', 'Upper and lower brackets'],
    ['full', 'Full example'],
    ['running', 'While you play'],
    ['careful', 'Changes that clear matches'],
  ];

  protected readonly roundRobin = roundRobinExample();
  protected readonly elimination = eliminationExample();
  protected readonly upperLower = upperLowerExample();

  readonly #steps = fullExample();
  protected readonly moments = ['Just drawn', '1v1s played', 'Groups played', 'All played'];
  protected readonly moment = signal(0);
  protected readonly stage = signal(0);
  protected readonly current = computed(() => this.#steps[this.moment()]);

  /** Shows the stage that is up next at that moment. */
  protected goTo(moment: number) {
    this.moment.set(moment);
    this.stage.set(Math.min(moment, 2));
  }
}
