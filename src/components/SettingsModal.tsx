import { useState } from 'react';
import { X, RotateCcw, Sliders, Monitor, Volume2, LogOut } from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  type GameSettings,
  type GraphicsQuality,
} from '../shared/types.ts';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onOpenLayoutEditor?: () => void;
  onExitToMenu?: () => void;
  onClose: () => void;
}

type SettingsTab = 'controls' | 'graphics' | 'audio';

const QUALITY_LABELS: Record<GraphicsQuality, string> = {
  low: 'Низкое',
  medium: 'Среднее',
  high: 'Высокое',
  ultra: 'Ультра',
};

export function SettingsModal({
  settings,
  onChange,
  onOpenLayoutEditor,
  onExitToMenu,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('controls');

  const update = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0b0e0c]/90 flex items-center justify-center p-2 sm:p-5">
      <div className="w-full max-w-2xl max-h-[90vh] bg-[#101511] border border-[#344035] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#283229] shrink-0">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#f1f2ea] leading-tight">
              Настройки игры
            </h2>
            <div className="text-xs text-[#9ea58f]">
              Управление, графика, звук — сохраняются автоматически
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-[#182019] hover:bg-[#242f26] border border-[#344035] text-[#dfe3d5] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 gap-1 p-2 border-b border-[#263027] shrink-0 bg-[#131814]">
          <button
            type="button"
            onClick={() => setTab('controls')}
            className={`min-h-[42px] px-2 flex items-center justify-center gap-1.5 text-xs font-medium border cursor-pointer ${
              tab === 'controls'
                ? 'bg-[#2a362c] border-[#d99a38] text-[#f5f6f0]'
                : 'bg-[#161c17] border-[#2c362d] text-[#aeb49f]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Управление</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('graphics')}
            className={`min-h-[42px] px-2 flex items-center justify-center gap-1.5 text-xs font-medium border cursor-pointer ${
              tab === 'graphics'
                ? 'bg-[#2a362c] border-[#d99a38] text-[#f5f6f0]'
                : 'bg-[#161c17] border-[#2c362d] text-[#aeb49f]'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>Графика</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('audio')}
            className={`min-h-[42px] px-2 flex items-center justify-center gap-1.5 text-xs font-medium border cursor-pointer ${
              tab === 'audio'
                ? 'bg-[#2a362c] border-[#d99a38] text-[#f5f6f0]'
                : 'bg-[#161c17] border-[#2c362d] text-[#aeb49f]'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Звук</span>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto tac-scroll p-4 space-y-4 text-xs">
          {tab === 'controls' && (
            <>
              <div className="space-y-2">
                <div className="flex justify-between text-[#d7dccb]">
                  <span>Чувствительность обзора</span>
                  <span className="font-mono-tac text-[#d99a38]">{settings.lookSensitivity.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={2.5}
                  step={0.05}
                  value={settings.lookSensitivity}
                  onChange={(e) => update('lookSensitivity', Number(e.target.value))}
                  className="w-full accent-[#d99a38] h-8 cursor-pointer"
                />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-[#d7dccb]">
                  <span>Чувствительность в прицеле (ADS)</span>
                  <span className="font-mono-tac text-[#d99a38]">{settings.adsSensitivity.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={2.0}
                  step={0.05}
                  value={settings.adsSensitivity}
                  onChange={(e) => update('adsSensitivity', Number(e.target.value))}
                  className="w-full accent-[#d99a38] h-8 cursor-pointer"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-[#a5ab96]">Сенсорные кнопки на экране</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['auto', 'Авто'],
                      ['always', 'Всегда вкл.'],
                      ['off', 'Выкл.'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => update('touchMode', val)}
                      className={`min-h-[42px] border text-xs font-medium cursor-pointer ${
                        settings.touchMode === val
                          ? 'bg-[#2a362c] border-[#d99a38] text-[#f5f6f0]'
                          : 'bg-[#161c17] border-[#2e382f] text-[#b4b9a6]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[#a5ab96]">Режим прицеливания (ПКМ / кнопка)</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['toggle', 'Нажатие (вкл/выкл)'],
                      ['hold', 'Удержание'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => update('adsMode', val)}
                      className={`min-h-[42px] border text-xs font-medium cursor-pointer ${
                        settings.adsMode === val
                          ? 'bg-[#2a362c] border-[#d99a38] text-[#f5f6f0]'
                          : 'bg-[#161c17] border-[#2e382f] text-[#b4b9a6]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-[#d7dccb]">
                  <span>Размер сенсорных кнопок</span>
                  <span className="font-mono-tac text-[#d99a38]">{Math.round(settings.buttonScale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={1.3}
                  step={0.05}
                  value={settings.buttonScale}
                  onChange={(e) => update('buttonScale', Number(e.target.value))}
                  className="w-full accent-[#d99a38] h-8 cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex items-center justify-between gap-2 min-h-[44px] px-3 bg-[#161c17] border border-[#2e382f] text-[#dde1d3] cursor-pointer">
                  <span>Левая кнопка «ОГОНЬ»</span>
                  <input
                    type="checkbox"
                    checked={settings.leftFireButton}
                    onChange={(e) => update('leftFireButton', e.target.checked)}
                    className="w-4 h-4 accent-[#d99a38]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 min-h-[44px] px-3 bg-[#161c17] border border-[#2e382f] text-[#dde1d3] cursor-pointer">
                  <span>Раскладка «Коготь» (4 пальца)</span>
                  <input
                    type="checkbox"
                    checked={settings.clawLayout}
                    onChange={(e) => update('clawLayout', e.target.checked)}
                    className="w-4 h-4 accent-[#d99a38]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 min-h-[44px] px-3 bg-[#161c17] border border-[#2e382f] text-[#dde1d3] cursor-pointer">
                  <span>Инверсия оси Y</span>
                  <input
                    type="checkbox"
                    checked={settings.invertY}
                    onChange={(e) => update('invertY', e.target.checked)}
                    className="w-4 h-4 accent-[#d99a38]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 min-h-[44px] px-3 bg-[#161c17] border border-[#2e382f] text-[#dde1d3] cursor-pointer">
                  <span>Гироскоп (наклон телефона)</span>
                  <input
                    type="checkbox"
                    checked={settings.gyroEnabled}
                    onChange={(e) => update('gyroEnabled', e.target.checked)}
                    className="w-4 h-4 accent-[#d99a38]"
                  />
                </label>
              </div>

              {onOpenLayoutEditor && (
                <button
                  type="button"
                  onClick={onOpenLayoutEditor}
                  className="w-full min-h-[46px] px-4 bg-[#263225] hover:bg-[#31412f] border border-[#d99a38] text-[#f5f3e8] text-xs font-display font-semibold tracking-wide flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sliders className="w-4 h-4 text-[#d99a38]" />
                  <span>Настроить расположение кнопок</span>
                </button>
              )}
            </>
          )}

          {tab === 'graphics' && (
            <>
              <div className="space-y-1.5">
                <div className="text-[#a5ab96]">Качество графики</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => update('quality', q)}
                      className={`min-h-[42px] border text-xs font-medium cursor-pointer ${
                        settings.quality === q
                          ? 'bg-[#2a362c] border-[#d99a38] text-[#f5f6f0]'
                          : 'bg-[#161c17] border-[#2e382f] text-[#b4b9a6]'
                      }`}
                    >
                      {QUALITY_LABELS[q]}
                    </button>
                  ))}
                </div>
                <div className="text-[11px] text-[#8d9480]">
                  Влияет на детализацию рельефа, количество деревьев/кустов и чёткость экрана
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-[#d7dccb]">
                  <span>Угол обзора (FOV)</span>
                  <span className="font-mono-tac text-[#d99a38]">{settings.fov}°</span>
                </div>
                <input
                  type="range"
                  min={58}
                  max={95}
                  step={1}
                  value={settings.fov}
                  onChange={(e) => update('fov', Number(e.target.value))}
                  className="w-full accent-[#d99a38] h-8 cursor-pointer"
                />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-[#d7dccb]">
                  <span>Плотность дымки / тумана</span>
                  <span className="font-mono-tac text-[#d99a38]">{Math.round(settings.fogDensity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={1.6}
                  step={0.05}
                  value={settings.fogDensity}
                  onChange={(e) => update('fogDensity', Number(e.target.value))}
                  className="w-full accent-[#d99a38] h-8 cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex items-center justify-between gap-2 min-h-[44px] px-3 bg-[#161c17] border border-[#2e382f] text-[#dde1d3] cursor-pointer">
                  <span>Динамические тени</span>
                  <input
                    type="checkbox"
                    checked={settings.shadows}
                    onChange={(e) => update('shadows', e.target.checked)}
                    className="w-4 h-4 accent-[#d99a38]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 min-h-[44px] px-3 bg-[#161c17] border border-[#2e382f] text-[#dde1d3] cursor-pointer">
                  <span>Маркеры противников и HP</span>
                  <input
                    type="checkbox"
                    checked={settings.showEnemyMarkers}
                    onChange={(e) => update('showEnemyMarkers', e.target.checked)}
                    className="w-4 h-4 accent-[#d99a38]"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 min-h-[44px] px-3 bg-[#161c17] border border-[#2e382f] text-[#dde1d3] cursor-pointer sm:col-span-2">
                  <span>Мини-радар в углу экрана (показывает врагов рядом)</span>
                  <input
                    type="checkbox"
                    checked={settings.showMinimap}
                    onChange={(e) => update('showMinimap', e.target.checked)}
                    className="w-4 h-4 accent-[#d99a38]"
                  />
                </label>
              </div>
            </>
          )}

          {tab === 'audio' && (
            <>
              <label className="flex items-center justify-between gap-2 min-h-[44px] px-3 bg-[#161c17] border border-[#2e382f] text-[#dde1d3] cursor-pointer">
                <span>Отключить весь звук</span>
                <input
                  type="checkbox"
                  checked={settings.muted}
                  onChange={(e) => update('muted', e.target.checked)}
                  className="w-4 h-4 accent-[#d99a38]"
                />
              </label>

              <div className="space-y-2">
                <div className="flex justify-between text-[#d7dccb]">
                  <span>Общая громкость</span>
                  <span className="font-mono-tac text-[#d99a38]">{Math.round(settings.masterVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.masterVolume}
                  onChange={(e) => update('masterVolume', Number(e.target.value))}
                  className="w-full accent-[#d99a38] h-8 cursor-pointer"
                />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-[#d7dccb]">
                  <span>Выстрелы, взрывы, шаги</span>
                  <span className="font-mono-tac text-[#d99a38]">{Math.round(settings.sfxVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.sfxVolume}
                  onChange={(e) => update('sfxVolume', Number(e.target.value))}
                  className="w-full accent-[#d99a38] h-8 cursor-pointer"
                />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-[#d7dccb]">
                  <span>Интерфейс и попадания</span>
                  <span className="font-mono-tac text-[#d99a38]">{Math.round(settings.uiVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.uiVolume}
                  onChange={(e) => update('uiVolume', Number(e.target.value))}
                  className="w-full accent-[#d99a38] h-8 cursor-pointer"
                />
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[#283229] flex flex-col gap-2 shrink-0 bg-[#131814]">
          {onExitToMenu && (
            <button
              type="button"
              onClick={onExitToMenu}
              className="w-full min-h-[42px] px-4 bg-[#2e1411] hover:bg-[#411b17] border border-[#8e3a30] text-[#f5d5cf] text-xs font-display font-semibold tracking-wide flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4 text-[#ef6858]" />
              <span>Выйти в меню</span>
            </button>
          )}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onChange({ ...DEFAULT_SETTINGS })}
              className="min-h-[42px] px-3 bg-[#1a221b] hover:bg-[#242e25] border border-[#344035] text-xs text-[#c7ccb9] flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Сброс</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-5 bg-[#d99a38] hover:bg-[#e5a847] text-[#111510] text-sm font-semibold cursor-pointer"
            >
              Готово
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
