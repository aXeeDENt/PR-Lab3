/* Copyright (c) 2021-25 MIT 6.102/6.031 course staff, all rights reserved.
 * Redistribution of original or derived work requires permission of course staff.
 */

import assert from 'node:assert';
import { Board } from './board.js';

/**
 * Example code for simulating a game.
 * 
 * PS4 instructions: you may use, modify, or remove this file,
 *   completing it is recommended but not required.
 * 
 * @throws Error if an error occurs reading or parsing the board
 */
async function simulationMain(): Promise<void> {
    const filename = 'boards/ab.txt';
    const board: Board = await Board.parse_From_File(filename);
    const size = 5;
    const players = 4;  
    const tries = 100;  // 100 moves each
    const min_Delay_ms = 0.2; 
    const max_Delay_ms = 3;  

    // start up one or more players as concurrent asynchronous function calls
    console.log('=== STRESS TEST ===');
    console.log(`Players: ${players}`);
    console.log(`Moves per player: ${tries}`);
    console.log(`Delay range: ${min_Delay_ms}ms - ${max_Delay_ms}ms`);
    console.log(`Total moves: ${players * tries}`);
    console.log('Starting...\n');

    const Start_Time = Date.now();
    const Player_Promises: Array<Promise<void>> = [];
    for (let ii = 0; ii < players; ++ii) {
        Player_Promises.push(player(ii));
    }
    await Promise.all(Player_Promises);

    const End_Time = Date.now();
    const duration = End_Time - Start_Time;
    console.log(`Total time: ${duration}ms`);
    console.log(`Moves per second: ${Math.round((players * tries) / (duration / 1000))}`);

    /** @param playerNumber player to simulate */
    async function player(playerNumber: number): Promise<void> {
        const playerId = `player${playerNumber}`;
        let Successful_Moves = 0;
        let failedMoves = 0;

        console.log(`${playerId} sees initial board:`);
        console.log(board.look(playerId));

        for (let jj = 0; jj < tries; ++jj) {
            try {
                await timeout(min_Delay_ms + Math.random() * (max_Delay_ms - min_Delay_ms));
                
                const r1 = randomInt(size);
                const c1 = randomInt(size);
                console.log(`${playerId} attempting to flip first card at (${r1}, ${c1})`);
                const Flip_Start = Date.now();
                const s1 = await board.flip(playerId, r1, c1);
                const Flip_Duration = Date.now() - Flip_Start;
                if (Flip_Duration > 50) {
                    console.log(`${playerId} waited ${Flip_Duration}ms for first card (another player had control)`);
                }
                console.log(`${playerId} successfully flipped first card`);
                Successful_Moves++;

                await timeout(min_Delay_ms + Math.random() * (max_Delay_ms - min_Delay_ms));
                
                const r2 = randomInt(size);
                const c2 = randomInt(size);
                console.log(`${playerId} attempting to flip second card at (${r2}, ${c2})`);
                const state2 = await board.flip(playerId, r2, c2);
                console.log(`${playerId} successfully flipped second card`);
                Successful_Moves++;
                
                if (state2.includes('my ')) {
                    const matches = state2.match(/my /g);
                    if (matches && matches.length === 2) {
                        console.log(`${playerId} found a matching pair!`);
                    }
                }
            } catch (err) {
                console.log(`${playerId} flip failed (card unavailable or removed)`);
                failedMoves++;
            }
        }
        
        console.log(`${playerId} finished: ${Successful_Moves} successful, ${failedMoves} failed`);
    }
}

/**
 * Random positive integer generator
 * 
 * @param max a positive integer which is the upper bound of the generated number
 * @returns a random integer >= 0 and < max
 */
function randomInt(max: number): number {
    return Math.floor(Math.random() * max);
}


/**
 * @param milliseconds duration to wait
 * @returns a promise that fulfills no less than `milliseconds` after timeout() was called
 */
async function timeout(milliseconds: number): Promise<void> {
    return new Promise<void>((resolve) => {
        setTimeout(resolve, milliseconds);
    });
}

void simulationMain();
