import { worldToSquare, isInsideBoard, squareCenter, BOARD } from '../world/boardCoordinates.js';

export class ChessInteraction {
  constructor({ board, pieces, interaction }) {
    this.board = board;
    this.pieces = pieces;
    this.interaction = interaction;
    this.activePiece = null;
    this.activeOrigin = null; // {col,row,x,y,z}
    this.hoverSquare = null;
    this.hoverPieceId = null;
    this.invalid = false;

    // Wire interaction callbacks.
    this.interaction.resolveTarget = (hit) => {
      const piece = this.pieces.getByProxy(hit?.object);
      return piece ? piece.root : null;
    };
    this._savedAllowTwoHand = this.interaction.allowTwoHand;
    this.interaction.onGrab = ({ hit, target }) => {
      const piece = this.pieces.getByProxy(hit?.object) || this.pieces.pieces.find((p) => p.root === target);
      if (!piece) {
        // Cube or other target: keep default behavior.
        this.activePiece = null;
        this.activeOrigin = null;
        this.board.clearHighlights();
        this.interaction.allowTwoHand = this._savedAllowTwoHand;
        return;
      }
      this.interaction.allowTwoHand = false; // no two-hand scale/rotate for chess pieces
      this.activePiece = piece;
      this.activeOrigin = { col: piece.col, row: piece.row, x: piece.root.position.x, y: piece.baseY, z: piece.root.position.z, square: piece.square };
      this.pieces.setSelected(piece, true);
      this.pieces.liftPiece(piece, true);
      this.board.clearHighlights();
      this.board.highlightSquare(this.activeOrigin.square, 'origin');
      this.hoverSquare = this.activeOrigin.square;
      this.invalid = false;
    };
    this.interaction.onRelease = () => {
      this.finishRelease();
      this.interaction.allowTwoHand = this._savedAllowTwoHand;
    };
    this.interaction.onHover = (hover) => {
      const piece = hover ? this.pieces.getByProxy(hover.hit?.object) : null;
      this.hoverPieceId = piece?.id || null;
    };

    this.interaction.setTargets(this.pieces.hitTargets, null);
  }

  update() {
    if (!this.activePiece) {
      this._syncIdleHover();
      return this.snapshot();
    }

    // Keep lifted piece above board surface while dragging.
    const p = this.activePiece.root.position;
    const lift = this.activePiece.baseY + 0.12;
    if (p.y < lift) p.y = lift;

    const sq = worldToSquare(p.x, p.z);
    const name = sq?.name || null;
    const invalid = !sq;
    if (name !== this.hoverSquare || invalid !== this.invalid) {
      this.board.clearHighlights();
      this.board.highlightSquare(this._originName(), invalid ? 'invalid' : 'origin');
      if (sq) this.board.highlightSquare(name, 'target');
      this.hoverSquare = name;
      this.invalid = invalid;
    }
    return this.snapshot();
  }

  _syncIdleHover() {
    if (this.hoverSquare) { this.board.clearHighlights(); this.hoverSquare = null; this.invalid = false; }
  }

  finishRelease() {
    const piece = this.activePiece;
    if (!piece) return;
    const p = piece.root.position;
    const inside = isInsideBoard(p.x, p.z);
    const sq = inside ? worldToSquare(p.x, p.z) : null;
    if (sq) {
      this.pieces.placePiece(piece, sq.col, sq.row);
    } else if (this.activeOrigin) {
      this.pieces.placePiece(piece, this.activeOrigin.col, this.activeOrigin.row);
      // ensure exact previous y
      piece.root.position.y = this.activeOrigin.y;
    }
    this.pieces.liftPiece(piece, false);
    this.pieces.setSelected(piece, false);
    this.board.clearHighlights();
    this.activePiece = null;
    this.activeOrigin = null;
    this.hoverSquare = null;
    this.invalid = false;
  }

  _originName() {
    if (!this.activeOrigin) return null;
    const { col, row } = this.activeOrigin;
    const file = 'abcdefgh'[col];
    return file + (row + 1);
  }

  _syncHover() {
    // idle hover feedback is handled by interaction state + board highlight via app if desired
  }

  snapshot() {
    return {
      activePieceId: this.activePiece?.id || null,
      hoverSquare: this.hoverSquare,
      invalid: this.invalid,
    };
  }
}

export function placePieceOnSquare(piece, col, row) {
  const c = squareCenter(col, row);
  piece.root.position.set(c.x, BOARD.y, c.z);
  piece.col = col; piece.row = row;
}
