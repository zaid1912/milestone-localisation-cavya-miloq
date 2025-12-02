import AnalyserForm from '@/components/forms/AnalyserForm'

const AnalyserPage = () => {
  return (
    <div>
      <div className="flex mb-6 flex-col">
        <h1 className="text-2xl text-center font-bold">Smart Document Analyser</h1>
        <p className="text-center text-sm font-medium">
          Complete confidentiality guaranteed - your files are encrypted, stored privately in your account,
          and
          never
          used to train AI models.
        </p>
      </div>
      <AnalyserForm />
    </div>
  )
}

export default AnalyserPage