import React from 'react';
import { CX3Theme } from './types';

interface CX3KeypadProps {
  theme: CX3Theme;
  onKeyPress: (key: string) => void;
}

interface ButtonItem {
  id: string;
  name: string;
  actionKey: string;
  image: string;
  row: number;
  col: number;
}

const BUTTONS: ButtonItem[] = [
  // Row 1
  { id: 'btn-flt', name: 'FLT', actionKey: 'FLT', image: '/cx3/button-flt.png', row: 1, col: 1 },
  { id: 'btn-plan', name: 'PLAN', actionKey: 'PLAN', image: '/cx3/button-plan.png', row: 1, col: 2 },
  { id: 'btn-up', name: 'UP', actionKey: 'UP', image: '/cx3/button-up.png', row: 1, col: 3 },
  { id: 'btn-timer', name: 'TIMER', actionKey: 'TIMER', image: '/cx3/button-timer.png', row: 1, col: 4 },
  { id: 'btn-calc', name: 'CALC', actionKey: 'CALC', image: '/cx3/button-calc.png', row: 1, col: 5 },

  // Row 2
  { id: 'btn-back', name: 'BACK', actionKey: 'BACK', image: '/cx3/button-back.png', row: 2, col: 1 },
  { id: 'btn-star', name: 'FAV', actionKey: 'FAV', image: '/cx3/button-star.png', row: 2, col: 2 },
  { id: 'btn-square', name: 'ENTER', actionKey: 'ENTER', image: '/cx3/button-square.png', row: 2, col: 3 },
  { id: 'btn-wb', name: 'W/B', actionKey: 'WB', image: '/cx3/button-wb.png', row: 2, col: 4 },
  { id: 'btn-set', name: 'SET', actionKey: 'SET', image: '/cx3/button-set.png', row: 2, col: 5 },

  // Row 3
  { id: 'btn-m', name: 'M', actionKey: 'M', image: '/cx3/button-m.png', row: 3, col: 1 },
  { id: 'btn-setunit', name: 'SET UNIT', actionKey: 'UNIT', image: '/cx3/button-setunit.png', row: 3, col: 2 },
  { id: 'btn-down', name: 'DOWN', actionKey: 'DOWN', image: '/cx3/button-down.png', row: 3, col: 3 },
  { id: 'btn-convunit', name: 'CONV UNIT', actionKey: 'CONV', image: '/cx3/button-convunit.png', row: 3, col: 4 },
  { id: 'btn-divide', name: 'DIVIDE', actionKey: '/', image: '/cx3/button-divide.png', row: 3, col: 5 },

  // Row 4
  { id: 'btn-c', name: 'C', actionKey: 'C', image: '/cx3/button-c.png', row: 4, col: 1 },
  { id: 'btn-7', name: '7', actionKey: '7', image: '/cx3/button-7.png', row: 4, col: 2 },
  { id: 'btn-8', name: '8', actionKey: '8', image: '/cx3/button-8.png', row: 4, col: 3 },
  { id: 'btn-9', name: '9', actionKey: '9', image: '/cx3/button-9.png', row: 4, col: 4 },
  { id: 'btn-x', name: 'MULTIPLY', actionKey: '*', image: '/cx3/button-x.png', row: 4, col: 5 },

  // Row 5
  { id: 'btn-bksp', name: 'BKSP', actionKey: 'BKSP', image: '/cx3/button-bksp.png', row: 5, col: 1 },
  { id: 'btn-4', name: '4', actionKey: '4', image: '/cx3/button-4.png', row: 5, col: 2 },
  { id: 'btn-5', name: '5', actionKey: '5', image: '/cx3/button-5.png', row: 5, col: 3 },
  { id: 'btn-6', name: '6', actionKey: '6', image: '/cx3/button-6.png', row: 5, col: 4 },
  { id: 'btn-minus', name: 'MINUS', actionKey: '-', image: '/cx3/button-minus.png', row: 5, col: 5 },

  // Row 6
  { id: 'btn-colon', name: 'COLON', actionKey: ':', image: '/cx3/button-colon.png', row: 6, col: 1 },
  { id: 'btn-1', name: '1', actionKey: '1', image: '/cx3/button-1.png', row: 6, col: 2 },
  { id: 'btn-2', name: '2', actionKey: '2', image: '/cx3/button-2.png', row: 6, col: 3 },
  { id: 'btn-3', name: '3', actionKey: '3', image: '/cx3/button-3.png', row: 6, col: 4 },
  { id: 'btn-plus', name: 'PLUS', actionKey: '+', image: '/cx3/button-plus.png', row: 6, col: 5 },

  // Row 7
  { id: 'btn-plusminus', name: '+/-', actionKey: '+/-', image: '/cx3/button-plusminus.png', row: 7, col: 1 },
  { id: 'btn-decimal', name: '.', actionKey: '.', image: '/cx3/button-decimal.png', row: 7, col: 2 },
  { id: 'btn-0', name: '0', actionKey: '0', image: '/cx3/button-0.png', row: 7, col: 3 },
  { id: 'btn-root', name: 'SQRT', actionKey: 'sqrt', image: '/cx3/button-root.png', row: 7, col: 4 },
  { id: 'btn-equals', name: 'EQUALS', actionKey: '=', image: '/cx3/button-equals.png', row: 7, col: 5 },
];

export const CX3Keypad: React.FC<CX3KeypadProps> = ({ onKeyPress }) => {
  return (
    <div id="keypad" className="w-full relative px-1 py-1">
      <div 
        id="flight-calculator-button-wrapper" 
        className="flight-calculator-buttons flex flex-wrap w-full max-w-[380px] mx-auto select-none"
      >
        {BUTTONS.map((btn) => (
          <button
            key={btn.id}
            id={btn.id}
            type="button"
            data-row={btn.row}
            data-col={btn.col}
            aria-label={btn.name}
            title={btn.id === 'btn-c' ? 'Clear filled value or reset selected option (C)' : btn.name}
            onClick={() => onKeyPress(btn.actionKey)}
            style={{
              backgroundImage: `url("${btn.image}")`,
            }}
            className={`
              flight-calculator-button 
              flight-calculator-button-${btn.id.replace('btn-', '')}
              w-[20%] h-[46px] xs:h-[50px] sm:h-[52px]
              bg-contain bg-no-repeat bg-center 
              cursor-pointer 
              transition-all duration-75 
              hover:opacity-85 hover:brightness-110
              active:scale-95 active:brightness-125
              focus:outline-none focus:ring-0
            `}
          >
            <span className="sr-only">{btn.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
