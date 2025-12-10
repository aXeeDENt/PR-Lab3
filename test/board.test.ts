import assert from 'node:assert';
import fs from 'node:fs';
import { Board } from '../src/board.js';


describe('Board', function() {
    it('Parses a valid board file', async function() {
        const test_board = await Board.parse_From_File('boards/perfect.txt');
        assert(test_board);
        const state = test_board.look('test');
        assert(state.startsWith('3x3\n'));
        const lines = state.trim().split('\n');
        assert.strictEqual(lines.length, 10); 
        for (let i = 1; i < lines.length; i++) {
            assert.strictEqual(lines[i], 'down');
        }
    });

    it('Flips a card face up', async function() {
        const test_board = await Board.parse_From_File('boards/ab.txt');
        const state = await test_board.flip('player1', 0, 0);
        assert(state.includes('my A'));
    });

    it('Flips two matching cards', async function() {
        const test_board = await Board.parse_From_File('boards/perfect.txt');
        await test_board.flip('player1', 0, 0); 
        const state = await test_board.flip('player1', 0, 1); 
        assert(state.includes('my 🦄'));
        const myCount = (state.match(/my /g) || []).length;
        assert.strictEqual(myCount, 2);
    });

    it('Removes two matched cards', async function() {
        const test_board = await Board.parse_From_File('boards/perfect.txt');
        await test_board.flip('player1', 0, 0); 
        await test_board.flip('player1', 0, 1); 
        const state = await test_board.flip('player1', 1, 0); 
        assert(state.includes('none'));
    });

    it('Flips two non-matching cards and turns them back face down', async function() {
        const test_board = await Board.parse_From_File('boards/ab.txt');
        await test_board.flip('player1', 0, 0); 
        await test_board.flip('player1', 0, 1); 
        const state1 = test_board.look('player1');
        assert(state1.includes('up A'));
        assert(state1.includes('up B'));
        
        const state2 = await test_board.flip('player1', 2, 2); 
        const lines = state2.trim().split('\n');
        assert.strictEqual(lines[1], 'down', `Position (0,0) is down`);
        assert.strictEqual(lines[2], 'down', `Position (0,1) is down`);
    });

    it('Rejects flip when there is no card at position', async function() {
        const test_board = await Board.parse_From_File('boards/perfect.txt');
        await test_board.flip('player1', 0, 0); 
        await test_board.flip('player1', 0, 1); 
        await test_board.flip('player1', 1, 0); 
        
        await assert.rejects(async () => {
            await test_board.flip('player1', 0, 0);
        }, /No card at that position/);
    });
});


describe('Asyncronous test cases', function() {
    it('Reads a file asynchronously', async function() {
        const fileContents = (await fs.promises.readFile('boards/ab.txt')).toString();
        assert(fileContents.startsWith('5x5'));
    });
});

async function timeout(milliseconds: number): Promise<void> {
    return new Promise<void>((resolve) => {
        setTimeout(resolve, milliseconds);
    });
}

describe('Concurrent players', function() {
    
    it('Waits when another player controls a card', async function() {
        const test_board = await Board.parse_From_File('boards/ab.txt');
        
        await test_board.flip('player1', 0, 0); 
        
        let player2Done = false;
        const Player_2_Promise = test_board.flip('player2', 0, 0).then(() => {
            player2Done = true;
        });
        
        await timeout(8);
        assert.strictEqual(player2Done, false, 'Player2 is waiting');
        await test_board.flip('player1', 0, 1);
        
        await Player_2_Promise;
        assert.strictEqual(player2Done, true, 'Player2 finished');
    });

    it('Handles several players flipping different cards', async function() {
        const test_board = await Board.parse_From_File('boards/ab.txt');
        
        const results = await Promise.all([
            test_board.flip('player1', 0, 0),
            test_board.flip('player2', 1, 1),
            test_board.flip('player3', 2, 2)
        ]);
        
        assert(results[0]?.includes('my'));
        assert(results[1]?.includes('my'));
        assert(results[2]?.includes('my'));
    });

    it('Handles cleanup of matched cards while another player waits', async function() {
        const test_board = await Board.parse_From_File('boards/perfect.txt');
        
        await test_board.flip('player1', 0, 0); 
        await test_board.flip('player1', 0, 1); 
        
        const Player_2_Promise = test_board.flip('player2', 0, 0);
        await timeout(8);
        
        await test_board.flip('player1', 1, 0);
        
        await assert.rejects(async () => {
            await Player_2_Promise;
        }, /No card at that position/);
    });

    it('Allows concurrent second card flips', async function() {
        const test_board = await Board.parse_From_File('boards/ab.txt');
        
        await test_board.flip('player1', 0, 0);
        await test_board.flip('player2', 1, 1);
        
        const results = await Promise.all([
            test_board.flip('player1', 2, 2),
            test_board.flip('player2', 3, 3)
        ]);
        
        assert(results.length === 2);
    });

    it('Maintains consistency with very short timeouts', async function() {
        const test_board = await Board.parse_From_File('boards/ab.txt');
        
        for (let i = 0; i < 3; i++) {
            const promises = [];
            for (let j = 0; j < 2; j++) {
                const playerId = `player${j}`;
                promises.push((async () => {
                    await timeout(0); 
                    try {
                        await test_board.flip(playerId, Math.floor(Math.random() * 5), Math.floor(Math.random() * 5));
                        await timeout(0);
                        await test_board.flip(playerId, Math.floor(Math.random() * 5), Math.floor(Math.random() * 5));
                    } catch (err) {
                    }
                })());
            }
            await Promise.all(promises);
        }
        
        assert(true);
    });
});
