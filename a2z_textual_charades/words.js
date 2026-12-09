// Secret words for Textual Charades: concrete, single words that are fun to describe.
// Grouped by category so players can pick one on the start screen ("all" mixes every group).
// Players don't see a word again until they've played the whole list (see loadPlayedWords in script.js).
window.CHARADES_CATEGORIES = {
  animals: {
    label: "Animals",
    words: [
      "cat", "dog", "penguin", "spider", "elephant", "butterfly", "giraffe", "kangaroo", "octopus",
      "dolphin", "shark", "whale", "owl", "eagle", "parrot", "flamingo", "peacock", "zebra", "lion",
      "tiger", "bear", "panda", "koala", "monkey", "gorilla", "camel", "horse", "donkey", "rabbit",
      "squirrel", "hedgehog", "turtle", "frog", "snake", "crocodile", "lizard", "snail", "bee",
      "ant", "mosquito", "jellyfish", "crab", "lobster", "seahorse", "bat", "wolf", "fox", "deer",
      "moose", "cow", "pig", "sheep", "goat", "chicken", "duck", "swan", "crow",
    ],
  },
  food: {
    label: "Food & drink",
    words: [
      "pizza", "honey", "coffee", "cheese", "bread", "butter", "pancake", "waffle", "sandwich",
      "burger", "taco", "sushi", "noodle", "popcorn", "chocolate", "cookie", "cake", "donut",
      "cupcake", "pie", "lemon", "banana", "apple", "watermelon", "pineapple", "strawberry",
      "cherry", "grape", "coconut", "avocado", "carrot", "potato", "onion", "garlic", "mushroom",
      "corn", "pumpkin", "pepper", "egg", "bacon", "soup", "salad", "tea", "milk", "juice",
      "lemonade", "cereal", "yogurt", "candy",
    ],
  },
  places: {
    label: "Places",
    words: [
      "ocean", "volcano", "castle", "garden", "library", "island", "desert", "forest", "museum",
      "airport", "hospital", "kitchen", "mountain", "bridge", "lighthouse", "circus", "beach",
      "jungle", "cave", "waterfall", "river", "lake", "farm", "zoo", "school", "stadium", "theater",
      "church", "bakery", "restaurant", "supermarket", "prison", "palace", "pyramid", "igloo",
      "tent", "cabin", "attic", "basement", "garage", "playground", "cemetery", "harbor", "market",
    ],
  },
  objects: {
    label: "Objects",
    words: [
      "piano", "candle", "bicycle", "umbrella", "mirror", "camera", "clock", "guitar", "violin",
      "telescope", "balloon", "diamond", "robot", "rocket", "train", "ghost", "dragon", "pirate",
      "key", "lock", "ladder", "hammer", "scissors", "needle", "pillow", "blanket", "chair",
      "table", "lamp", "window", "door", "bottle", "cup", "spoon", "fork", "knife", "plate",
      "kettle", "toaster", "fridge", "oven", "microwave", "television", "radio", "computer",
      "phone", "keyboard", "microphone", "backpack", "wallet", "mask", "watch", "ring", "necklace",
      "crown", "helmet", "sword", "shield", "anchor", "compass", "map", "flag", "trophy", "medal",
      "bell", "drum", "trumpet", "flute", "magnet", "battery", "lightbulb", "envelope", "stamp",
      "calendar", "newspaper", "book", "pencil", "eraser", "crayon", "paintbrush", "globe", "dice",
      "puzzle", "kite", "yoyo", "skateboard", "surfboard", "parachute", "sled",
    ],
  },
  nature: {
    label: "Nature",
    words: [
      "rainbow", "moon", "sun", "star", "comet", "planet", "galaxy", "cloud", "thunder",
      "lightning", "tornado", "hurricane", "snow", "rain", "fog", "wind", "ice", "iceberg",
      "glacier", "earthquake", "tree", "flower", "rose", "sunflower", "cactus", "leaf", "seed",
      "acorn", "pinecone", "shell", "pearl", "feather", "sand", "rock", "fire", "smoke",
    ],
  },
  vehicles: {
    label: "Vehicles",
    words: [
      "car", "bus", "truck", "tractor", "ambulance", "helicopter", "airplane", "submarine", "boat",
      "sailboat", "canoe", "motorcycle", "scooter", "taxi", "spaceship",
    ],
  },
  people: {
    label: "People",
    words: [
      "astronaut", "doctor", "nurse", "teacher", "chef", "firefighter", "detective", "magician",
      "clown", "wizard", "witch", "knight", "queen", "king", "princess", "vampire", "zombie",
      "mermaid", "superhero", "ninja", "cowboy", "farmer", "pilot", "scientist", "artist", "dancer",
      "singer", "athlete", "baby",
    ],
  },
  activities: {
    label: "Activities",
    words: [
      "wedding", "birthday", "holiday", "vacation", "picnic", "camping", "fishing", "swimming",
      "dancing", "painting", "cooking", "gardening", "reading", "sleeping", "yoga", "karate",
      "chess", "soccer", "basketball", "baseball", "tennis", "golf", "bowling", "boxing",
      "marathon", "concert", "parade", "festival", "funeral", "graduation",
    ],
  },
  ideas: {
    label: "Ideas & feelings",
    words: [
      "winter", "summer", "autumn", "spring", "morning", "midnight", "dream", "nightmare", "memory",
      "secret", "silence", "music", "laughter", "friendship", "freedom", "luck", "danger", "hunger",
    ],
  },
};

// Every word in one list, for code that doesn't care about categories.
window.CHARADES_WORDS = Object.values(window.CHARADES_CATEGORIES).flatMap((category) => category.words);
