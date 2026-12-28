// FR-021j: the search field above a list on the wall.
import { SearchIcon, SkipIcon } from './Icons';

export function SearchBox({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="saved-search">
      <SearchIcon />
      <input
        type="text"
        role="searchbox"
        aria-label={label}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onChange('');
          if (e.key === 'Enter') e.currentTarget.blur(); // puts the phone's keyboard away
        }}
      />
      {value && (
        <button
          type="button"
          className="icon-btn"
          aria-label="Clear search"
          onClick={() => onChange('')}
        >
          <SkipIcon />
        </button>
      )}
    </div>
  );
}
