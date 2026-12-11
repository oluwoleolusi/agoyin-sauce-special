function CampaignStrip() {
  const state = campaignState()
  if (state === 'ended') return null
  return (
    <div className="bg-brand px-4 py-2 text-center text-sm font-semibold text-cream">
      {state === 'live' ? 'Christmas offers now on' : 'Christmas offers'}, {CHRISTMAS.period}:{' '}
      <Link to="/christmas-sale" className="underline">
        bundles with free delivery
      </Link>{' '}
      ·{' '}
      <Link to="/christmas-gifts" className="underline">
        gift sets for Lagos
      </Link>
    </div>
  )
}
