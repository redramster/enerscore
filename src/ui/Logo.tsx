import '@fontsource/libertinus-sans/latin-400.css';
import logo from './logo.png';

export function Logo() {
  return (
    <div className="brand">
      <img className="logoMark" src={logo} alt="" />
      <span className="logoWord">Enerscore</span>
    </div>
  );
}
