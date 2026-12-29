import type { Trial } from './records'

export type MiniLesson = {
  id: Trial['lesson']
  title: string
  body: string
  question: string
  answer: string
  rubric: { fact: string; explanation: string; connection: string }
}

export const demo: MiniLesson = {
  id: 'display',
  title: 'The baker’s window',
  body: `A baker sets six tiny cakes in a straight row. The centers of the first and last cakes lie exactly 40 centimeters apart. She wants the same distance between every pair of neighboring centers. Count the gaps by walking from the first cake to the last. Each arrival after the first cake ends one gap. Six cakes give five gaps, so the spacing is 40 divided by 5, or 8 centimeters.

Now put the same six cakes on a circular guide. Following the guide all the way around adds a gap from the last cake back to the first. To keep 8 centimeters between neighbors along the guide, the loop must measure 48 centimeters. Both calculations use distances along the marked path. Measuring straight across a curve or leaving unmeasured margins at the ends would change the problem.`,
  question:
    'A park has a circular path 60 meters long and a separate straight path 60 meters long. Place signs every 10 meters along each path. The straight path needs a sign at both ends. How many signs does each path need, and why?',
  answer:
    'The loop needs six signs and the straight path needs seven. Both have six gaps. On the loop the sixth gap ends at the first sign. On the straight path it ends at a new sign.',
  rubric: {
    fact: 'Six cakes in a straight row have five gaps between consecutive centers.',
    explanation: 'The first center starts the measurement. Each later center completes one gap.',
    connection:
      'Closing a path adds a final gap back to the start, changing the relationship between the number of positions and the total length.',
  },
}

export const lessons: MiniLesson[] = [
  {
    id: 'prints',
    title: 'Last print before sunset',
    body: `Each poster in a print shop needs two minutes at a press, three minutes on a drying stand and one minute at a cutter, in that order. Each station holds one poster. All the posters are ready at the start. Each station starts its next job as soon as it can. The first finished poster takes six minutes because it must visit every station.

While that first poster dries, the press can start the next one. The drying stand sets the pace because it takes longest. With room for posters to wait and no time spent moving them, a finished poster emerges every three minutes after the first. The fourth finishes at minute 15, after three more intervals. If a single operator had to attend each poster throughout all three stages, work on several posters at once would be impossible.`,
    question:
      'Four costumes are ready together. Each needs fitting (4 minutes), trimming (3) and packing (2), in that order. The three stations can work simultaneously, one costume per station. Costumes move instantly, may wait and start each stage as soon as possible. Which station should cut one minute per costume to finish the batch earliest? Give the finishing time and explain your choice.',
    answer:
      'Shorten fitting. The first costume takes eight minutes after any of the changes. With fitting shortened, the longest stage takes three minutes, so the fourth finishes at minute 17 (8 + 3 × 3). Either other change leaves a four-minute stage and finishes at minute 20.',
    rubric: {
      fact: 'The drying stand is the slowest station at three minutes per poster.',
      explanation:
        'The first poster must complete the stages in sequence, while later posters can be at different stations at the same time.',
      connection:
        'The longest stage limits the pace after the first poster. The time for a batch combines the first completion with one interval for each remaining poster.',
    },
  },
  {
    id: 'mural',
    title: 'The mural at Gate Nine',
    body: `A station mural consists of tiles with a blue face and a silver face. A move turns over exactly two different tiles anywhere on the wall. Compare the current mural with the design you want. Mark every position whose color is wrong. Turning two marked tiles removes two marks. Turning two correct tiles adds two. Turning one of each leaves the number of marks unchanged.

The target has zero marks. An odd count can never reach zero because each move changes the count by an even number. With an even count, pair up the marked tiles and flip each pair once. Six wrong tiles need exactly three moves because no move can fix more than two. This construction depends on being able to choose any pair. Restrictions on which tiles can turn together could prevent it.`,
    question:
      'Tokens 1 through 6 each have a star and a moon on opposite faces. Only 1 and 4 show stars. A move flips any two different tokens. Design A shows stars only at 2 and 6. Design B shows stars only at 2, 4 and 6. Show a shortest sequence to reach one design. Explain why fewer moves cannot work and why the other design is impossible.',
    answer:
      'Only A is reachable. Pair the four wrong positions in any order. For example, flip 1 with 2, then 4 with 6. Each move fixes at most two positions, so two moves are necessary. B has three wrong positions (1, 2 and 6). Each move changes that count by an even number, so it stays odd.',
    rubric: {
      fact: 'A legal move flips exactly two distinct tiles, and any pair is allowed.',
      explanation:
        'Each move adds two mismatches, removes two or leaves the count unchanged. An odd count cannot reach zero.',
      connection:
        'An even set of mismatches can be split into pairs. Fixing one pair per move reaches the lower bound of half the mismatch count.',
    },
  },
  {
    id: 'sketches',
    title: 'Two shelves at closing time',
    body: `A librarian counts sketches in eight notebooks. Two notebooks on the upper shelf average three sketches each. Six on the lower shelf average seven each. The shelves therefore contain six and 42 sketches. Together they hold 48 sketches in eight notebooks, giving an average of six sketches per notebook.

Why is the answer closer to seven than to three? Six of the eight notebooks come from the lower shelf, so that shelf contributes six copies of its average to the total. Averaging the two shelf averages directly would give five. That calculation gives each shelf equal weight regardless of how many notebooks it holds. Even if each shelf keeps its own average, increasing the share of notebooks from the upper shelf can pull the overall figure down. The calculation needs group sizes measured in the same units.`,
    question:
      'A walking club records ten trips each month. In May, two short trips average 2 km and eight long trips average 5 km. In June, eight short trips average 3 km and two long trips average 6 km. Both categories grew longer on average. By how many kilometers per trip did the overall mean rise or fall? Explain why.',
    answer:
      'It fell by 0.8 km per trip. May totaled 2 × 2 + 8 × 5 = 44 km, an average of 4.4 km. June totaled 8 × 3 + 2 × 6 = 36 km, an average of 3.6 km. The shift toward short trips more than offset the increase within each category.',
    rubric: {
      fact: 'The collection averages six sketches per notebook.',
      explanation:
        'Multiplying each group’s average by its size recovers its total. Dividing the combined total by the total count gives equal weight to each notebook.',
      connection:
        'Changing the proportion of notebooks from each shelf can change the combined average even if both group averages stay fixed.',
    },
  },
  {
    id: 'courtyard',
    title: 'The winter courtyard',
    body: `A courtyard design uses square paving stones on a grid. Each side measures one meter. A strip of trim runs along every side facing empty ground, including the edges around any holes. One stone needs four meters of trim. Two stones side by side need six meters because their shared boundary hides one side of each stone. Touching only at a corner hides no sides.

Imagine adding a stone to a space that touches three existing stones along full sides. Three previously exposed sides disappear and the new stone contributes just one exposed side. The trim gets two meters shorter even though the paved area grows. In general, begin with four new sides and subtract two for each shared side. This rule assumes whole sides meet and all exposed edges count, even those inside the design.`,
    question:
      'Eight square booths occupy a three-by-three grid with only the center empty. Each exposed side needs one meter of rail, including around the empty center. Move a corner booth into the center. How many meters of rail are needed before and after? Explain the effect of moving the booth.',
    answer:
      'The original grid needs 16 meters, with 12 outside and four around the center. Removing the corner removes two exposed sides and exposes two others, leaving the length unchanged. Filling the center hides four exposed sides and adds none. The new total is 12 meters.',
    rubric: {
      fact: 'Two stones side by side need six meters of trim.',
      explanation:
        'A shared boundary removes two sides from the exposed total, one from each neighboring stone.',
      connection:
        'Area and exposed edge length can move in opposite directions. A stone that shares three sides covers more boundary than it adds.',
    },
  },
  {
    id: 'matinee',
    title: 'After the matinee',
    body: `A small theater offers two activities to the 24 people who attended a show. Fifteen sign up for a backstage tour and twelve for a costume workshop. Each person can sign up once for each activity. Five people put their names on both lists. Adding the list lengths gives 27 entries because each of those five people appears twice.

To find the number of people doing at least one activity, keep one entry per attendee on the combined list and remove the five extra entries. That leaves 22 people. Subtract this count from the full audience of 24 to find the two people who chose neither activity. The audience total matters because someone on neither list leaves no trace on either sheet. This calculation assumes every name belongs to the audience and that neither sheet contains duplicate registrations.`,
    question:
      'An exhibition contains 50 postcards. Thirty show a building, 24 show a river and eight show neither. Each postcard is counted once in every category that fits. How many show exactly one of the two subjects? Explain how you account for cards that show both.',
    answer:
      'Thirty show exactly one subject. The 42 cards showing at least one subject make 54 category entries. The 12 extra entries identify 12 cards showing both. Subtract those 12 from the 42 distinct cards to get 30.',
    rubric: {
      fact: 'Five audience members signed up for both activities.',
      explanation:
        'Adding both list lengths counts each shared person twice. Subtracting the shared count once gives the number of distinct participants.',
      connection:
        'Participants and nonparticipants together make up the audience, so the full audience size supplies the information missing from the two lists.',
    },
  },
  {
    id: 'planetarium',
    title: 'Stars on a painted ceiling',
    body: `A row of toothed wheels turns a model sky. Watch them all from the same side. All the teeth have the same spacing. The teeth on the outside of neighboring wheels mesh without slipping. As one tooth passes the contact point on the first wheel, one tooth passes on the next. A wheel with 24 teeth turning once clockwise therefore turns a wheel with 12 teeth twice counterclockwise.

The second wheel also touches a third wheel with eight teeth. During those two turns, the second wheel passes 24 teeth to the third. The third turns three times clockwise. The middle wheel carries the tooth count through the row, while each contact reverses the direction. If the axles can move to fit, resizing the middle wheel changes its speed but leaves the end ratio unchanged. This assumes a single row with no extra wheels sharing an axle.`,
    question:
      'A toy train’s 15-tooth wheel drives a 10-tooth wheel through one middle wheel. Matching teeth mesh externally without slipping. Viewed from one side, the first wheel makes eight clockwise turns. How many turns does the last wheel make, and which way? Remove the middle wheel, move the remaining wheels to mesh directly and repeat the eight clockwise turns. What changes, and why?',
    answer:
      'The first wheel passes 15 × 8 = 120 teeth. The last makes 120 ÷ 10 = 12 turns clockwise with two contacts. With one direct contact it makes 12 turns counterclockwise. The contact count changes the direction while the same number of teeth still passes.',
    rubric: {
      fact: 'One external contact reverses the direction of rotation.',
      explanation:
        'Matching teeth pass the contact point one for one, so a wheel with fewer teeth makes more turns for the same number of teeth passed.',
      connection:
        'A middle wheel passes on the same tooth count while adding a reversal. This separates the end speed ratio from the end direction.',
    },
  },
  {
    id: 'gallery',
    title: 'A morning at the gallery',
    body: `A curator receives four prints in order, labeled Lake, Orchard, Bridge and Mill. Each arrival goes on top of the previous prints. The curator can remove a print only from the top. The newest arrival, Mill, comes off first. Bridge follows it, then Orchard, then Lake. The first arrival leaves last because every later print lies above it.

The curator wants to show the prints in arrival order. She moves them one at a time from the top of the first pile onto the top of an empty second pile. Mill goes to the bottom of the new pile. Lake goes on last and is now on top, ready to show first. Each complete transfer reverses the order from top to bottom. Moving several prints together as a block can preserve their internal order and change the result.`,
    question:
      'Each of two tubes opens at only one end and has room for five rings in single file. The first holds red, blue, gold and green rings from the opening inward. Move them into the empty tube one at a time. After moving two, insert a white ring into the second tube. Finish the transfer. In what order do the five rings leave the second tube, and why?',
    answer:
      'Green, gold, white, blue, red. Red entered the empty tube first and is deepest. The white ring went in after blue and before gold. Each later insertion sits closer to the open end.',
    rubric: {
      fact: 'Mill, the last print received, is first to leave the original pile.',
      explanation:
        'Adding and removing at the same end puts every later arrival ahead of an earlier one.',
      connection:
        'The first item removed becomes the bottom item in the second pile. Transferring every item individually reverses the pile and restores arrival order.',
    },
  },
  {
    id: 'quartet',
    title: 'A quartet on Thursdays',
    body: `A quartet compares two recording rooms for a month of sessions. The oak room charges 12 credits once for the month plus two credits per session. The blue room charges four credits once plus four per session. The oak room costs eight extra credits up front, but every session costs two credits less there. Both rooms are available whenever the group needs them.

After four sessions the accumulated saving is eight credits, exactly covering the difference between the monthly charges. Each room then costs 20 credits. With fewer sessions the blue room costs less. With more, the oak room costs less. To find the crossing point, divide the difference between the fixed charges by the saving on each session. This comparison assumes the same services and a constant price per session. A free fifth session or a second monthly fee would change the calculation.`,
    question:
      'Two stalls print identical badges. The first charges 15 credits once per order plus two credits per badge. The second charges six credits per badge with no order fee. What is the smallest whole number of badges in one order that saves at least five credits at the first stall? Show why one fewer fails.',
    answer:
      'Five badges. Each badge saves four credits toward the initial 15-credit fee and the desired five-credit saving. Five badges save 5 × 4 − 15 = 5 credits. Four badges save only 4 × 4 − 15 = 1 credit.',
    rubric: {
      fact: 'The oak room’s per-session charge is two credits lower than the blue room’s.',
      explanation:
        'The fee difference occurs once while the per-session saving accumulates with every session.',
      connection:
        'When cumulative savings equal the extra fee, total costs agree. Additional sessions favor the room with the lower per-session cost.',
    },
  },
]
