import { Component } from "react";

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || "An unexpected rendering error occurred.",
    };
  }

  componentDidCatch(error) {
    console.error("LEGENDS UI ErrorBoundary caught:", error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: "100vh",
            display: "grid",
            placeItems: "center",
            padding: "2rem",
            background: "#070d0d",
            color: "#ffffff",
            textAlign: "center",
          }}
        >
          <div
            style={{
              maxWidth: "460px",
              background: "#151b1b",
              border: "1px solid rgba(255, 103, 0, 0.35)",
              borderRadius: "12px",
              padding: "2rem",
            }}
          >
            <p style={{ color: "#ff6700", fontSize: "0.78rem", letterSpacing: "0.14em", margin: "0 0 0.5rem" }}>
              LEGENDS / RECOVERY
            </p>
            <h1 style={{ margin: "0 0 0.75rem", fontSize: "1.5rem" }}>Something went wrong.</h1>
            <p style={{ color: "#a4b0b0", fontSize: "0.9rem", marginBottom: "1.5rem" }}>
              {this.state.message}
            </p>
            <div style={{ display: "flex", gap: "0.75rem", justifyContent: "center", flexWrap: "wrap" }}>
              <button
                className="button button--primary"
                onClick={() => {
                  this.setState({ hasError: false, message: "" });
                  window.location.assign("/home");
                }}
                type="button"
              >
                Go to Home
              </button>
              <button
                className="button button--outline"
                onClick={() => window.location.reload()}
                type="button"
              >
                Reload page
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
