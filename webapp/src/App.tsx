import { Navigate, Route, Routes } from 'react-router-dom'
import AdminApp from './admin/AdminApp'
import Header from './components/Header'
import Hero from './components/Hero'
import About from './components/About'
import Services from './components/Services'
import Mission from './components/Mission'
import Booking from './components/Booking'
import Contact from './components/Contact'
import Footer from './components/Footer'
import Divider from './components/Divider'
import KeyHabilitiesAccordion from './components/KeyHabilitiesAccordion'

function PublicSite() {
  return (
    <div className="bg-background text-on-background font-body-md min-h-screen flex flex-col antialiased selection:bg-primary-container selection:text-on-primary-container">
      <Header />
      <main className="flex-grow flex flex-col items-center w-full">
        <Hero />
        <Divider />
        <About />
        <Services />
        <KeyHabilitiesAccordion />
        <Mission />
        <Booking />
        <Contact />
      </main>
      <Footer />
    </div>
  )
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<PublicSite />} />
      <Route path="/admin/*" element={<AdminApp />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default App
