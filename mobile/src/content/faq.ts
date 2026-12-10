// Every answer describes what the app does today: update an answer when the feature it talks about changes.
export const FAQ = [
    {
        title: "Rae",
        questions: [
            {
                question: "Does Rae create the music?",
                answer: "Rae doesn't generate music. She curates existing songs by real artists, choosing tracks that fit your idea and arranging them into a mixtape.",
            },
            {
                question: "Why did Rae leave out a song I asked for?",
                answer: "Rae suggests real songs, and Chorae checks them against MusicBrainz before saving your tape. If a song can't be matched, it is left out.",
            },
            {
                question: "Why does Rae ask questions?",
                answer: "An idea can mean different things to different people. Rae asks questions to get a better feel for what you're imagining before she starts choosing songs.",
            },
            {
                question: "How does Rae use my music taste?",
                answer: "Rae gets the artists and albums in your taste as a starting point, not a set of rules. You can also choose how familiar you want your tapes to be: close to what you love, a mix of familiar and new, or mostly new discoveries.",
            },
            {
                question: "Can I tell Rae more about me, or keep an artist off my tapes?",
                answer: "Yes! Head to Settings > Rae. You can leave her a note about yourself and how you listen to music. You can also add artists to Do not disturb (my ears), and Rae will avoid them unless you specifically ask for one of their songs.",
            },
        ],
    },
    {
        title: "Making tapes",
        questions: [
            {
                question: "How many generations can I make?",
                answer: "You can make up to 5 generations in any rolling 24-hour window. That includes starting a new tape and making another take of an existing one. Each slot becomes available again 24 hours after it started, so your limit replenishes one slot at a time. You can always check how many you have left before talking to Rae.",
            },
            {
                question: "What happens if making a tape fails?",
                answer: "You can try again from the same screen. If it fails before Rae started writing to it, it doesn't count as a complete tape. Your limit stays the same.",
            },
            {
                question: "What is Story mode?",
                answer: "Story mode gives your tape a narrative arc. Rae organizes the songs into sides, taking you from one part of the story to the next.",
            },
        ],
    },
    {
        title: "Takes",
        questions: [
            {
                question: "What's a take?",
                answer: "A version of your tape. The first one Rae makes is take 1. If it's not quite right, tap Start a new take at the end of the tape, tell Rae what to change, and she makes the next one. She keeps what works and changes the rest.",
            },
            {
                question: "Can I go back to an earlier take?",
                answer: "Of course. Open All takes, choose the one you want, and tap Restore. Your other takes stay saved, so you can switch between them whenever you like.",
            },
            {
                question: "Does Rae remember what I asked for before?",
                answer: "Yes. When making another take, Rae can see the feedback you've given across the tape's history. Earlier changes carry forward unless your latest request says otherwise.",
            },
            {
                question: "What does New next to a song mean?",
                answer: "It means that song wasn't in the take this one was made from. In the takes list, you can also see how many songs were added, kept, or removed.",
            },
            {
                question: "Can I delete a take?",
                answer: "Yes, any take except the one you're on. Open it and tap Delete this take. The other takes keep their numbers.",
            },
        ],
    },
    {
        title: "Your tapes",
        questions: [
            {
                question: "Can I listen to my tapes in Chorae?",
                answer: "Not directly. Chorae is a place to discover and curate music, not a streaming service. Listening integrations are planned for the future.",
            },
            {
                question: "Can I rename a tape or change its cover?",
                answer: "Yes. Open the tape and tap the pencil at the top. You can rename it, choose a cover of your own, or go back to its original album grid.",
            },
            {
                question: "Does deleting a take or a whole tape give me a slot back?",
                answer: "No. A deleted tape or take of one still counts as something Rae worked on and does add up to your limit.",
            },
            {
                question: "Who can see my tapes and my taste?",
                answer: "Only you. Sharing features aren't available yet.",
            },
        ],
    },
];