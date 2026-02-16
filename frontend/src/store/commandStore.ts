import { create } from 'zustand';
import type { CommandEntry } from '../types';

interface CommandState {
  // Command history (newest first)
  commands: CommandEntry[];

  // Maximum number of commands to keep in history
  maxHistory: number;

  // Actions
  addCommand: (command: Omit<CommandEntry, 'id' | 'timestamp'>) => string;
  updateCommand: (id: string, updates: Partial<CommandEntry>) => void;
  removeCommand: (id: string) => void;
  clearCommands: () => void;
  clearDeviceCommands: (deviceId: number) => void;
}

export const useCommandStore = create<CommandState>((set) => ({
  commands: [],
  maxHistory: 50,

  addCommand: (command) => {
    const id = `cmd-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const newCommand: CommandEntry = {
      ...command,
      id,
      timestamp: new Date(),
    };

    set((state) => {
      const commands = [newCommand, ...state.commands].slice(0, state.maxHistory);
      return { commands };
    });

    return id;
  },

  updateCommand: (id, updates) => {
    set((state) => ({
      commands: state.commands.map((cmd) =>
        cmd.id === id ? { ...cmd, ...updates } : cmd
      ),
    }));
  },

  removeCommand: (id) => {
    set((state) => ({
      commands: state.commands.filter((cmd) => cmd.id !== id),
    }));
  },

  clearCommands: () => {
    set({ commands: [] });
  },

  clearDeviceCommands: (deviceId) => {
    set((state) => ({
      commands: state.commands.filter((cmd) => cmd.deviceId !== deviceId),
    }));
  },
}));

// Selector for commands by device
export const useDeviceCommands = (deviceId: number) => {
  return useCommandStore((state) =>
    state.commands.filter((cmd) => cmd.deviceId === deviceId)
  );
};
