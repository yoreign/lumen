// Handwritten English retrieval probes. The partner is one useful connection,
// not an exhaustive relevance judgment. Some other notes are deliberately close.
type Note = { title: string; body: string }

export const pairs: { left: Note; right: Note }[] = [
  {
    left: {
      title: 'Opportunity cost',
      body: 'Choosing one use for a scarce resource means giving up the best alternative. That sacrifice matters even when no money changes hands.',
    },
    right: {
      title: 'Our free rehearsal room',
      body: 'If the choir takes the hall on Saturday, we lose the chance to rent it out for a wedding. I should put the forgone fee in the concert budget.',
    },
  },
  {
    left: {
      title: 'Cutting chapter six',
      body: 'I keep defending those pages because they took a month to write. Would I leave them in if somebody handed me the manuscript today?',
    },
    right: {
      title: 'Sunk costs',
      body: 'An irreversible investment is the same under every remaining option. The decision to continue a project should turn on future benefits and expenses.',
    },
  },
  {
    left: {
      title: 'The first poster is expensive',
      body: 'The print shop charges for making a screen once per design. Ordering a hundred copies spreads that setup fee much further than ordering ten.',
    },
    right: {
      title: 'Average cost in a factory',
      body: 'As production rises within an existing plant, each unit carries a smaller share of the fixed overhead. The amount spent on raw material per item may stay constant.',
    },
  },
  {
    left: {
      title: 'Who pays for the delivery?',
      body: 'A truck parked in the cycle lane saves the driver a walk. Everyone on a bike has to wait for a gap in traffic, a delay missing from the shipping bill.',
    },
    right: {
      title: 'Negative externalities',
      body: 'When a transaction imposes a burden on outsiders, the price agreed by buyer and seller can understate the social cost. Noise from a late concert is one example.',
    },
  },
  {
    left: {
      title: 'Comparative advantage',
      body: 'Even the more productive trading partner can gain from specialization. What counts is how much of one good each side gives up to produce another.',
    },
    right: {
      title: 'Who should draw the maps?',
      body: 'In an hour Ana can translate six pages or illustrate two routes, while Ben can manage two pages or one route. Ana wins both races, yet assigning the artwork to Ben sacrifices less translation.',
    },
  },
  {
    left: {
      title: 'An alarm at the sorting office',
      body: 'Out of a thousand parcels, the scanner flags all five damaged boxes and ten intact ones. Only a third of the warnings point to a real problem.',
    },
    right: {
      title: 'Why the base rate matters',
      body: 'For a rare condition, false positives can outnumber correct detections even with a highly sensitive test. Start with the prevalence before interpreting a positive result.',
    },
  },
  {
    left: {
      title: 'Survivorship bias',
      body: 'A study of firms still in business misses the ventures that failed. A strategy common among the winners might have been just as popular among the losers.',
    },
    right: {
      title: 'Was old furniture really better?',
      body: 'The antique shop is full of sturdy chairs from a century ago. All the flimsy ones that broke and went to the dump are absent from my sample.',
    },
  },
  {
    left: {
      title: 'A puzzle in the admissions tables',
      body: 'One group has a higher acceptance rate in each department but a lower one across the college. Most of its applications went to the most selective programs.',
    },
    right: {
      title: 'Simpson’s paradox',
      body: 'Pooling categories can reverse a comparison that holds within every stratum. Look at the unequal weights behind the two overall averages.',
    },
  },
  {
    left: {
      title: 'Regression toward the mean',
      body: 'An extreme observation often combines a persistent difference with a temporary fluctuation. On a second measurement the random part is unlikely to be as exceptional.',
    },
    right: {
      title: 'Did the coach’s lecture help?',
      body: 'The coach gives a stern talk only after an unusually bad game. Even without a speech, the team would tend to play closer to its usual level next time.',
    },
  },
  {
    left: {
      title: 'A mansion changes the headline',
      body: 'Replacing the most expensive sale with a much bigger one raises the average house price. The figure for the home halfway down the sorted list stays put.',
    },
    right: {
      title: 'Resistance to outliers',
      body: 'A median depends on rank, so moving a single high value farther into the upper tail need not affect it. The arithmetic mean responds to the full magnitude of that change.',
    },
  },
  {
    left: {
      title: 'Negative feedback',
      body: 'A controller compares its reading with a target and acts to shrink the error. Overshooting the set point reverses the direction of the correction.',
    },
    right: {
      title: 'The float in a water tank',
      body: 'As the level rises, a lever gradually closes the inlet valve. Drawing off water lowers the float and lets more flow in.',
    },
  },
  {
    left: {
      title: 'The evening bus spiral',
      body: 'Fewer riders mean less fare income, so the operator cuts departures. The longer wait then drives away still more passengers.',
    },
    right: {
      title: 'Reinforcing loops',
      body: 'A change can set off a chain of effects that amplifies the original shift. Positive feedback can accelerate a decline as readily as it can fuel growth.',
    },
  },
  {
    left: {
      title: 'Capacity of a production line',
      body: 'With several stages in series, the slowest station limits sustained throughput. Improving a faster step may simply build up inventory before the bottleneck.',
    },
    right: {
      title: 'The queue at lunch',
      body: 'The kitchen can plate sixty meals an hour but the only cashier can handle forty customers. Adding another cook would leave more trays waiting at the till.',
    },
  },
  {
    left: {
      title: 'Opening night preparations',
      body: 'Painting the scenery takes four days, then the crew needs two to install it. The costumes take three days in parallel, so a one-day delay in sewing still leaves us ready on time.',
    },
    right: {
      title: 'Finding the critical path',
      body: 'The longest chain of dependent tasks determines the earliest possible finish of a project. Shorter branches have some slack before they hold up completion.',
    },
  },
  {
    left: {
      title: 'Temporal locality',
      body: 'A value accessed recently is often requested again soon. A small fast cache takes advantage of that tendency by keeping a copy nearby.',
    },
    right: {
      title: 'The workbench shelf',
      body: 'During a repair I leave the tools I just used within reach. It saves repeated trips to the cupboard when the next hinge needs the same screwdriver.',
    },
  },
  {
    left: {
      title: 'Reversing a drawing edit',
      body: 'I added a circle, a line and a caption in that order. Pressing Undo twice erased the words first and the stroke second, leaving the shape.',
    },
    right: {
      title: 'A stack of plates',
      body: 'Each clean dish goes on top of the pile. Taking from the top means the last item put away is the next one to come out.',
    },
  },
  {
    left: {
      title: 'Vector graphics',
      body: 'A drawing stored as geometric paths can be rendered at different resolutions. A bitmap has only its original grid of color samples to work with.',
    },
    right: {
      title: 'From a business card to a billboard',
      body: 'The tiny screenshot of our logo turns blocky when enlarged. The designer’s file describes the curves themselves, so the printer can produce crisp edges at any size.',
    },
  },
  {
    left: {
      title: 'The scale on a hiking map',
      body: 'At 1 to 25,000, a centimeter along the printed trail represents 250 meters on the ground. A winding route needs to be measured along its bends.',
    },
    right: {
      title: 'Building a miniature stage',
      body: 'Every length in the model is one fiftieth of the real dimension. I divide the height of the scenery and the width of the floor by the same factor to preserve proportions.',
    },
  },
  {
    left: {
      title: 'Annual parallax',
      body: 'Astronomers observe a nearby star from opposite sides of Earth’s orbit. Its apparent shift against distant objects gives a clue to how far away it is.',
    },
    right: {
      title: 'Looking out of a train',
      body: 'Fence posts seem to race past the window while hills barely move. As my viewpoint changes, the closest features sweep through the largest angles.',
    },
  },
  {
    left: {
      title: 'Keeping a swing going',
      body: 'A small push at the right moment on each trip builds a large arc. Pushing at an unrelated rhythm can undo the energy I added on the previous pass.',
    },
    right: {
      title: 'Mechanical resonance',
      body: 'A periodic force near a structure’s natural frequency can produce a surprisingly strong vibration. Damping limits the amplitude that develops.',
    },
  },
  {
    left: {
      title: 'Destructive interference',
      body: 'When two equal waves arrive with opposite displacements, a crest meets a trough. Their contributions add to zero at that point.',
    },
    right: {
      title: 'Quiet inside the earcups',
      body: 'The headphones generate a sound timed to counter the steady drone of an engine. At the ear, an increase in air pressure from one source coincides with a decrease from the other.',
    },
  },
  {
    left: {
      title: 'Tuning a pair of strings',
      body: 'I hear a slow pulsing when the pitches are nearly in tune. As I adjust one string to match the other, the swells grow farther apart.',
    },
    right: {
      title: 'Beat frequency',
      body: 'Two pure tones at 440 and 443 hertz drift in and out of phase. Their combination reaches a loudness peak three times per second.',
    },
  },
  {
    left: {
      title: 'Depth of field',
      body: 'With focal length and focus distance fixed, a smaller aperture extends the range that looks acceptably sharp. The tradeoff is less light reaching the sensor.',
    },
    right: {
      title: 'A portrait against a busy street',
      body: 'Opening the lens wide softened the buildings behind the sitter while her eyes stayed clear. I had to shorten the exposure to keep the picture from getting too bright.',
    },
  },
  {
    left: {
      title: 'Why a pinhole image flips',
      body: 'Light traveling from the top of a scene passes through a tiny opening and reaches the bottom of the screen. Rays from the ground cross the same point on their way up.',
    },
    right: {
      title: 'An upside-down street on the wall',
      body: 'In a darkened room a gap in the shutters projected a faint view of the houses outside. The roofs appeared below the doors even without a lens.',
    },
  },
  {
    left: {
      title: 'The spare key in the play',
      body: 'We saw the visitor slip a spare key into her pocket in the opening scene. When the host proudly locks the door, the audience already knows why his confidence is misplaced.',
    },
    right: {
      title: 'Dramatic irony',
      body: 'A character’s words can carry a second meaning because spectators know a fact the speaker has yet to discover. The gap often creates suspense.',
    },
  },
  {
    left: {
      title: 'An unreliable narrator',
      body: 'A first-person account can reveal more than its teller intends. Contradictions between the storyteller’s judgments and the events described invite readers to question that version.',
    },
    right: {
      title: 'Whose diary should I trust?',
      body: 'The explorer insists that nobody warned him about the winter crossing. A few pages later he copies out a letter begging him to wait until spring.',
    },
  },
  {
    left: {
      title: 'Reading a Spanish timetable',
      body: 'I translated actual as “real” and got confused. In horario actual, the word means “current,” even though it looks exactly like its English cousin.',
    },
    right: {
      title: 'False friends',
      body: 'Similar spelling across languages can hide a difference in meaning. Check a familiar-looking expression against its context before trusting the resemblance.',
    },
  },
  {
    left: {
      title: 'Passive voice and agency',
      body: 'Moving the recipient of an action into the subject position lets a writer leave the agent unnamed. That choice can change where a sentence directs attention.',
    },
    right: {
      title: 'A gap in the council minutes',
      body: '“The records were destroyed” tells me what happened to the files. Rewriting it as “The clerk destroyed the records” makes someone responsible, a detail the original account omits.',
    },
  },
  {
    left: {
      title: 'My misleading vocabulary quiz',
      body: 'I could pick the right French noun from four choices but drew a blank when I had to say it aloud from a picture. The alternatives supplied clues I would miss in conversation.',
    },
    right: {
      title: 'Recognition and recall',
      body: 'Identifying a previously seen answer can rely on familiarity. Producing it from memory requires retrieving the missing information with fewer cues.',
    },
  },
  {
    left: {
      title: 'Spacing study sessions',
      body: 'Distributing practice over separate days often improves later retention compared with concentrating the same total time in one sitting. The useful gap depends partly on when the test will be.',
    },
    right: {
      title: 'A different rehearsal calendar',
      body: 'I have an hour to learn my lines for next month’s performance. I’ll try twenty minutes on Monday, Thursday and Sunday instead of spending the entire hour tonight.',
    },
  },
  {
    left: {
      title: 'A better geometry worksheet',
      body: 'With every triangle problem on the same page, I knew which formula to use before reading the question. Shuffling circles, rectangles and triangles forced me to choose a method each time.',
    },
    right: {
      title: 'Interleaved practice',
      body: 'Alternating related categories gives learners repeated opportunities to tell them apart. A block of similar exercises removes much of the need to decide which strategy applies.',
    },
  },
  {
    left: {
      title: 'Independent corroboration',
      body: 'Several accounts provide stronger support for a historical claim when they arise from separate observations. Tracing the origin of each report helps avoid counting a single witness twice.',
    },
    right: {
      title: 'Three newspapers, one telegram',
      body: 'The local papers all give the same unusual spelling of the captain’s name. Their agreement looks less impressive after I found the wire dispatch they reproduced.',
    },
  },
]

// No intended match in this collection. These can still share vocabulary
// with a paired note, and a reader might reasonably find a new association.
export const orphans: Note[] = [
  {
    title: 'Pitch of a roof',
    body: 'A rise of four inches over a horizontal run of twelve inches is written as 4 in 12. The run is measured level, along the plan of the building.',
  },
  {
    title: 'A voice vote in committee',
    body: 'The chair asks for the ayes and then the noes, judging the result by ear. A close call can prompt a demand for a counted vote.',
  },
  {
    title: 'A field guide to clouds',
    body: 'Cirrus usually appears as thin, wispy streaks high in the sky. The delicate filaments consist mostly of ice crystals.',
  },
  {
    title: 'Balancing a kitchen scale',
    body: 'I put the empty bowl on the platform and pressed tare. The display returned to zero so I could weigh the flour directly.',
  },
  {
    title: 'Cracks in a glaze',
    body: 'The fine web of lines on the bowl is called crazing. It can form as pottery cools if the glassy coating contracts more than the clay beneath it.',
  },
  {
    title: 'The grain in an oak board',
    body: 'Quarter-sawn oak often shows pale, shiny flecks on its face. The saw has cut along the broad rays that extend outward from the center of the trunk.',
  },
]
