import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AdminTokenProvider } from './state/admin-token'
import './index.css'
import '@xyflow/react/dist/style.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AdminTokenProvider>
        <App />
      </AdminTokenProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
