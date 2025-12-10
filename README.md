# PR Lab 3 (Memory Scramble)
## Tatarintev Denis, FAF-232

This project implements Memory Scramble, a multiplayer card-matching game where several players interact with the same board at the same time.
The main difficulty is making sure the board behaves correctly even when many players flip cards simultaneously.
Because of that, the core of this lab is about shared mutable state, asynchronous rules, and safe concurrency.

## 1. Project Structure
```powershell
src/
  board.ts 
  commands.ts 
  server.ts  
  simulation.ts 

test/
  board.test.ts 

boards/
  perfect.txt 
  ab.txt 
  zoom.txt 

public/
  index.html
```

This is everything needed to run the full game through the server or the simulation.

## 2. Board ADT 

The Board class stores:
- A grid of card states
- Players and which cards they currently control
- Previous cards (for cleanup)
- Deferred objects for waiting players
- A version number (for watch subscribers)

A card can be:
```ts
type CardState =
  | { status: "none" }
  | { status: "down"; card: string }
  | { status: "up"; card: string; controller?: string };
```

Each player is stored as:
```ts
interface PlayerState {
  controlled_Cards: Array<{ row: number; col: number }>;
  previous_Cards?: Array<{ row: number; col: number }>;
  previous_Matched?: boolean;
  waiting_For?: { row: number; col: number; deferred: Deferred<void> };
}
```

The abstraction: it represents a playable Memory Scramble board where each card has a state and may belong to a controlling player.

The representation invariant ensures:
- All card positions exist
- A card is controlled by at most one player
- A player controls at most two cards
- If two cards are controlled, they must match
- Version number is always ≥ 0

## . Concurrency

To make waiting work without blocking:
- A custom Deferred is used
- When a card is busy, a player gets a Deferred and waits
- When the card becomes free or removed, the Deferred resolves and the player continues
- `map()` and `watch()` also use this mechanism

A second important idea is that second cards never wait, which eliminates deadlock cycles.

## 4. Game Rules

This game follows the official rules from the lab description.
Here is a more human-readable version:

### First Flip (First Card)
- If card is invalid → error
- If face-down → flip up and take control
- If face-up but free → take control
- If controlled by someone else → you wait until it becomes free (Deferred)
- This is the only place where a player waits.

### Second Flip (Second Card)

This one behaves differently:
- If invalid → drop first card and error
- If it belongs to someone else → drop first card and error
- If face-down → flip it
- If it matches the first → you keep them
- If it doesn’t match → you lose both

Second flips never wait.
This is what prevents deadlocks.

## 5. `map()` — Changing the Board

`map()` applies a function to every card on the board.
The function can be async.

Key idea:
If two positions contain “A”, the mapping function is called once, and both A’s become the same transformed symbol.

Status (up/down) and controller stay the same.

## 6. `watch()` — Subscribing to Changes

`watch(playerId)` waits until the board changes.
When the board updates:
- version++
- all watchers wake up
- each watcher gets the updated board as a string

## 7. Tests

There are 12 tests covering:
- First/second card rules
- Waiting mechanics
- Notifications
- Cleanup
- `map()` behavior
- Deadlock-free operation
- Many interleavings
- Simultaneous watchers

## 8. Results
### Server with perfect.txt
```powershell
server now listening at http://localhost:8080
```

![alt text](image.png)

### After run simulation
```powershell
...
player3 flip failed (card unavailable or removed)
player3 attempting to flip first card at (0, 2)
player3 flip failed (card unavailable or removed)
player3 finished: 22 successful, 97 failed
player0 attempting to flip first card at (2, 0)
player0 flip failed (card unavailable or removed)
player0 attempting to flip first card at (1, 1)
player0 flip failed (card unavailable or removed)
player0 attempting to flip first card at (4, 1)
player0 flip failed (card unavailable or removed)
player0 finished: 25 successful, 94 failed
Total time: 1703ms
Moves per second: 235
```

### After test run
```powershell
  Board
    ✔ Parses a valid board file
    ✔ Flips a card face up
    ✔ Flips two matching cards
    ✔ Removes two matched cards
    ✔ Flips two non-matching cards and turns them back face down
    ✔ Rejects flip when there is no card at position

  Asyncronous test cases
    ✔ Reads a file asynchronously

  Concurrent players
    ✔ Waits when another player controls a card
    ✔ Handles several players flipping different cards
    ✔ Handles cleanup of matched cards while another player waits
    ✔ Allows concurrent second card flips
    ✔ Maintains consistency with very short timeouts (91ms)


  12 passing (143ms)
  ```

## 9. Running the Project
### Install
`npm install`

### Start Server
`npm start 8080 boards\perfect.txt` here is example with `perfect.txt`

### Run Simulation
`npm run simulation`

### Run Tests
`npm test`

### Your server will then be available on:
`http://localhost:8080`
