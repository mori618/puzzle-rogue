import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import DebugScreen from './DebugScreen.jsx';

describe('DebugScreen', () => {
  it('ミニゲームを単独で起動できる', () => {
    render(<DebugScreen onClose={vi.fn()} />);
    fireEvent.click(screen.getByTestId('debug-launch-minigame_janken'));
    expect(screen.getByTestId('minigame-janken')).toBeTruthy();
  });

  it('全12種の起動ボタンがある', () => {
    render(<DebugScreen onClose={vi.fn()} />);
    expect(screen.getAllByTestId(/^debug-launch-/)).toHaveLength(12);
  });
});
