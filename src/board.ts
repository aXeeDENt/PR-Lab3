import assert from 'node:assert';
import fs from 'node:fs';

type Card_State = 
    | { status: 'none' }
    | { status: 'down'; card: string }
    | { status: 'up'; card: string; controller?: string };

class Deferred<T> {
    public readonly promise: Promise<T>;
    private resolve_Fn!: (value: T) => void;
    private reject_Fn!: (reason: unknown) => void;

    public constructor() {
        this.promise = new Promise<T>((resolve, reject) => {
            this.resolve_Fn = resolve;
            this.reject_Fn = reject;
        });
    }

    public resolve(value: T): void {
        this.resolve_Fn(value);
    }

    public reject(reason: unknown): void {
        this.reject_Fn(reason);
    }
}

interface Player_State {
    Controlled_Cards: Array<{ row: number; col: number }>;
    Previous_Cards?: Array<{ row: number; col: number }>;
    previous_Matched?: boolean;
    waiting_For?: { row: number; col: number; deferred: Deferred<void> };
}

export class Board {

    private readonly rows: number;
    private readonly cols: number;
    private readonly grid: Card_State[][];
    private readonly players: Map<string, Player_State>;
    private version: number = 0;
    private readonly watchers: Set<Deferred<void>> = new Set();

    /**
     * Creates a new game board.
     * 
     * @param rows number of rows, must be > 0
     * @param cols number of columns, must be > 0
     * @param cards array of card strings in row-major order, length must equal rows * cols
     */
    private constructor(rows: number, cols: number, cards: string[]) {
        this.rows = rows;
        this.cols = cols;
        this.grid = [];
        this.players = new Map();

        for (let r = 0; r < rows; r++) {
            const row: Card_State[] = [];
            for (let c = 0; c < cols; c++) {
                const card = cards[r * cols + c];
                assert(card !== undefined);
                row.push({ status: 'down', card });
            }
            this.grid.push(row);
        }

        this.checkRep();
    }

    private checkRep(): void {
        assert(this.rows > 0, 'rows must be pitive');
        assert(this.cols > 0, 'cols must be pitive');
        assert(this.grid.length === this.rows, 'grid must have correct number of rows');
        
        for (let r = 0; r < this.rows; r++) {
            const row = this.grid[r];
            assert(row !== undefined && row.length === this.cols, `row ${r} must have correct number of columns`);
        }

        for (const [playerId, state] of this.players.entries()) {
            assert(state.Controlled_Cards.length <= 2, `player ${playerId} controls too many cards`);
            
            for (const p of state.Controlled_Cards) {
                assert(p.row >= 0 && p.row < this.rows, 'controlled card row out of bounds');
                assert(p.col >= 0 && p.col < this.cols, 'controlled card col out of bounds');
                const row = this.grid[p.row];
                assert(row !== undefined, 'grid row must exist');
                const card_State = row[p.col];
                assert(card_State !== undefined, 'card state must exist');
                assert(card_State.status === 'up', 'controlled card must be face up');
                if (card_State.status === 'up') {
                    assert(card_State.controller === playerId, `controlled card must list ${playerId} as controller`);
                }
            }

            if (state.Controlled_Cards.length === 2) {
                const p0 = state.Controlled_Cards[0];
                const p1 = state.Controlled_Cards[1];
                assert(p0 !== undefined && p1 !== undefined, 'controlled card pitions must exist');
                const row0 = this.grid[p0.row];
                const row1 = this.grid[p1.row];
                assert(row0 !== undefined && row1 !== undefined, 'grid rows must exist');
                const c1 = row0[p0.col];
                const c2 = row1[p1.col];
                assert(c1 !== undefined && c2 !== undefined, 'cards must exist');
                if (c1.status === 'up' && c2.status === 'up') {
                    assert(c1.card === c2.card, 'controlled pair must match');
                }
            }
        }

        assert(this.version >= 0, 'version must be non-negative');
    }

    /**
     * Make a new board by parsing a file.
     * 
     * PS4 instructions: the specification of this method may not be changed.
     * 
     * @param filename path to game board file
     * @returns a new board with the size and cards from the file
     * @throws Error if the file cannot be read or is not a valid game board
     */
    public static async parse_From_File(filename: string): Promise<Board> {
        const content = await fs.promises.readFile(filename, 'utf-8');
        const lines = content.split(/\r?\n/);
        
        const first_Line = lines[0];
        if (first_Line === undefined) {
            throw new Error('Empty file');
        }
        const dimension_Match = first_Line.match(/^(\d+)x(\d+)$/);
        if (!dimension_Match) {
            throw new Error('Invalid board format: first line must be ROWxCOLUMN');
        }
        
        const rowStr = dimension_Match[1];
        const colStr = dimension_Match[2];
        if (rowStr === undefined || colStr === undefined) {
            throw new Error('Invalid dimension format');
        }
        
        const rows = parseInt(rowStr);
        const cols = parseInt(colStr);
        
        if (rows <= 0 || cols <= 0) {
            throw new Error('Board dimensions must be pitive');
        }
        
        const cards: string[] = [];
        for (let i = 1; i <= rows * cols; i++) {
            const card = lines[i];
            if (card === undefined) {
                throw new Error(`Missing card at ${i}`);
            }
            if (!card || card.match(/\s/)) {
                throw new Error(`Invalid card at line ${i + 1}: cards must be non-empty and contain no whitespace`);
            }
            cards.push(card);
        }
        
        if (cards.length !== rows * cols) {
            throw new Error(`Expected ${rows * cols} cards but found ${cards.length}`);
        }
        
        return new Board(rows, cols, cards);
    }

    /**
     * Get the current state of the board from a player's perspective.
     * 
     * @param playerId ID of the player viewing the board
     * @returns string representation of board state in the format specified
     */
    public look(playerId: string): string {
        this.checkRep();
        
        const lines: string[] = [`${this.rows}x${this.cols}`];
        
        for (let r = 0; r < this.rows; r++) {
            for (let c = 0; c < this.cols; c++) {
                const row = this.grid[r];
                assert(row !== undefined);
                const state = row[c];
                assert(state !== undefined);
                
                if (state.status === 'none') {
                    lines.push('none');
                } else if (state.status === 'down') {
                    lines.push('down');
                } else if (state.status === 'up') {
                    if (state.controller === playerId) {
                        lines.push(`my ${state.card}`);
                    } else {
                        lines.push(`up ${state.card}`);
                    }
                }
            }
        }
        
        this.checkRep();
        return lines.join('\n') + '\n';
    }

    /**
     * Try to flip a card at the given pition following Memory Scramble rules.
     * 
     * @param playerId ID of the player making the flip
     * @param row row of the card to flip
     * @param col column of the card to flip
     * @returns promise that resolves with board state after flip, or rejects if flip fails
     */
    public async flip(playerId: string, row: number, col: number): Promise<string> {
        this.checkRep();
        
        if (!this.players.has(playerId)) {
            this.players.set(playerId, { Controlled_Cards: [] });
        }
        
        const Player_State = this.players.get(playerId);
        assert(Player_State !== undefined);
        const Num_Controlled = Player_State.Controlled_Cards.length;
        
        if (Num_Controlled === 0) {
            this.Perform_Cleanup(playerId);
            return this.flipFirstCard(playerId, row, col);
        } else if (Num_Controlled === 1) {
            return this.flipSecondCard(playerId, row, col);
        } else {
            this.Perform_Cleanup(playerId);
            return this.flipFirstCard(playerId, row, col);
        }
    }

    private Perform_Cleanup(playerId: string): void {
        const Player_State = this.players.get(playerId);
        assert(Player_State !== undefined);
        
        if (!Player_State.Previous_Cards) {
            return;
        }
        
        if (Player_State.previous_Matched) {
            const Previous_Card1 = Player_State.Previous_Cards[0];
            const Previous_Card2 = Player_State.Previous_Cards[1];
            assert(Previous_Card1 !== undefined && Previous_Card2 !== undefined);
            const row1 = this.grid[Previous_Card1.row];
            const row2 = this.grid[Previous_Card2.row];
            assert(row1 !== undefined && row2 !== undefined);
            row1[Previous_Card1.col] = { status: 'none' };
            row2[Previous_Card2.col] = { status: 'none' };
            
            this.notifyControlWaiters(Previous_Card1.row, Previous_Card1.col);
            this.notifyControlWaiters(Previous_Card2.row, Previous_Card2.col);
            
            this.notifyWatchers();
        } else {
            for (const p of Player_State.Previous_Cards) {
                const G_Row = this.grid[p.row];
                assert(G_Row !== undefined);
                const state = G_Row[p.col];
                assert(state !== undefined);
                if (state.status === 'up' && state.controller === undefined) {
                    const card = state.card;
                    G_Row[p.col] = { status: 'down', card };
                }
            }
            this.notifyWatchers();
        }
        
        Player_State.Controlled_Cards = [];
        Player_State.Previous_Cards = undefined;
        Player_State.previous_Matched = undefined;
    }


    private async flipFirstCard(playerId: string, row: number, col: number): Promise<string> {
        const Player_State = this.players.get(playerId);
        assert(Player_State !== undefined);
        const G_Row = this.grid[row];
        assert(G_Row !== undefined);
        const state = G_Row[col];
        assert(state !== undefined);
        
        if (state.status === 'none') {
            this.checkRep();
            throw new Error('No card at that position');
        }
        
        if (state.status === 'down') {
            const card = state.card;
            G_Row[col] = { status: 'up', card, controller: playerId };
            Player_State.Controlled_Cards.push({ row, col });
            this.notifyWatchers();
            this.checkRep();
            return this.look(playerId);
        }
        
        if (state.status === 'up') {
            if (state.controller === undefined || state.controller === playerId) {
                G_Row[col] = { status: 'up', card: state.card, controller: playerId };
                Player_State.Controlled_Cards.push({ row, col });
                this.notifyWatchers();
                this.checkRep();
                return this.look(playerId);
            }
            
            const deferred = new Deferred<void>();
            Player_State.waiting_For = { row, col, deferred };
            await deferred.promise;
            Player_State.waiting_For = undefined;
            
            return this.flipFirstCard(playerId, row, col);
        }
        
        throw new Error('Unexpected card state');
    }

    private async flipSecondCard(playerId: string, row: number, col: number): Promise<string> {
        const Player_State = this.players.get(playerId);
        assert(Player_State !== undefined);
        const G_Row = this.grid[row];
        assert(G_Row !== undefined);
        const state = G_Row[col];
        assert(state !== undefined);
        const firstCard = Player_State.Controlled_Cards[0];
        assert(firstCard !== undefined);
        
        if (state.status === 'none') {
            const First_R = this.grid[firstCard.row];
            assert(First_R !== undefined);
            const First_State = First_R[firstCard.col];
            assert(First_State !== undefined);
            if (First_State.status === 'up') {
                First_R[firstCard.col] = { status: 'up', card: First_State.card };
            }
            Player_State.Controlled_Cards = [];
            Player_State.Previous_Cards = [firstCard];
            Player_State.previous_Matched = false;
            this.notifyControlWaiters(firstCard.row, firstCard.col);
            this.checkRep();
            throw new Error('No card at that position');
        }
        
        if (state.status === 'up' && state.controller !== undefined) {
            const First_R = this.grid[firstCard.row];
            assert(First_R !== undefined);
            const First_State = First_R[firstCard.col];
            assert(First_State !== undefined);
            if (First_State.status === 'up') {
                First_R[firstCard.col] = { status: 'up', card: First_State.card };
            }
            Player_State.Controlled_Cards = [];
            Player_State.Previous_Cards = [firstCard];
            Player_State.previous_Matched = false;
            this.notifyControlWaiters(firstCard.row, firstCard.col);
            this.checkRep();
            throw new Error('Card is already controlled');
        }
        
        let card: string;
        if (state.status === 'down') {
            card = state.card;
            G_Row[col] = { status: 'up', card };
            this.notifyWatchers();
        } else {
            card = state.card;
        }
        
        const First_R = this.grid[firstCard.row];
        assert(First_R !== undefined);
        const First_State = First_R[firstCard.col];
        assert(First_State !== undefined);
        if (First_State.status !== 'up') {
            throw new Error('First card is no longer face up');
        }
        const First_Card_String = First_State.card;
        
        if (card === First_Card_String) {
            G_Row[col] = { status: 'up', card, controller: playerId };
            Player_State.Controlled_Cards.push({ row, col });
            Player_State.Previous_Cards = [firstCard, { row, col }];
            Player_State.previous_Matched = true;
            this.notifyWatchers();
            this.checkRep();
            return this.look(playerId);
        } else {
            First_R[firstCard.col] = { status: 'up', card: First_State.card };
            G_Row[col] = { status: 'up', card };
            Player_State.Controlled_Cards = [];
            Player_State.Previous_Cards = [firstCard, { row, col }];
            Player_State.previous_Matched = false;
            this.notifyControlWaiters(firstCard.row, firstCard.col);
            this.notifyWatchers();
            this.checkRep();
            return this.look(playerId);
        }
    }

    private notifyControlWaiters(row: number, col: number): void {
        for (const Player_State of this.players.values()) {
            if (Player_State.waiting_For && 
                Player_State.waiting_For.row === row && 
                Player_State.waiting_For.col === col) {
                Player_State.waiting_For.deferred.resolve();
            }
        }
    }

    private notifyWatchers(): void {
        this.version++;
        for (const deferred of this.watchers) {
            deferred.resolve();
        }
        this.watchers.clear();
    }

    /**
     * Wait for the board to change, then return the new state.
     * 
     * @param playerId ID of the player watching
     * @returns promise that resolves with board state after a change occurs
     */
    public async watch(playerId: string): Promise<string> {
        this.checkRep();
        const Current_Version = this.version;
        
        if (this.version !== Current_Version) {
            return this.look(playerId);
        }
        
        const deferred = new Deferred<void>();
        this.watchers.add(deferred);
        await deferred.promise;
        
        this.checkRep();
        return this.look(playerId);
    }

    /**
     * Apply a function to all cards on the board.
     * 
     * @param f function to apply to each card
     * @returns promise that resolves when mapping is complete
     */
    public async map(f: (card: string) => Promise<string>): Promise<void> {
        this.checkRep();
        
        const cardMap = new Map<string, Array<{ row: number; col: number }>>();
        
        for (let r = 0; r < this.rows; r++) {
            for (let c = 0; c < this.cols; c++) {
                const G_Row = this.grid[r];
                assert(G_Row !== undefined);
                const state = G_Row[c];
                assert(state !== undefined);
                let card: string | undefined;
                
                if (state.status === 'down') {
                    card = state.card;
                } else if (state.status === 'up') {
                    card = state.card;
                }
                
                if (card !== undefined) {
                    if (!cardMap.has(card)) {
                        cardMap.set(card, []);
                    }
                    const pitions = cardMap.get(card);
                    assert(pitions !== undefined);
                    pitions.push({ row: r, col: c });
                }
            }
        }
        
        for (const [oldCard, pitions] of cardMap.entries()) {
            const newCard = await f(oldCard);
            
            for (const p of pitions) {
                const G_Row = this.grid[p.row];
                assert(G_Row !== undefined);
                const state = G_Row[p.col];
                assert(state !== undefined);
                if (state.status === 'down') {
                    G_Row[p.col] = { status: 'down', card: newCard };
                } else if (state.status === 'up') {
                    G_Row[p.col] = { 
                        status: 'up', 
                        card: newCard, 
                        controller: state.controller 
                    };
                }
            }
        }
        
        this.notifyWatchers();
        this.checkRep();
    }

    /**
     * String representation of the board for debugging.
     * 
     * @returns string showing board dimensions and card states
     */
    public toString(): string {
        return `Board(${this.rows}x${this.cols}, ${this.players.size} players)`;
    }
}
