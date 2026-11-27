
export default function ICAOOrganizationChart() {
  return (
    <div className="w-full py-8 lg:py-16 px-1 md:px-4 bg-white border-y border-slate-100 mt-12 mb-16 overflow-x-auto selection:bg-fly-blue/10 custom-scrollbar">
      <div className="min-w-[700px] lg:min-w-0 max-w-5xl mx-auto flex flex-col items-center font-sans tracking-tight not-prose">
        
        {/* Header Title */}
        <div className="mb-8 md:mb-12 text-center w-full">
          <h2 className="text-xl md:text-2xl font-bold text-slate-900 tracking-[0.2em] uppercase">AIR REGULATIONS</h2>
        </div>

        {/* Tree Structure */}
        <div className="relative flex flex-col items-center w-full">
          
          {/* ASSEMBLY */}
          <div className="w-[300px] md:w-[400px] border-2 border-slate-900 p-4 bg-white relative">
            <h3 className="text-[24px] leading-[36px] font-black uppercase mb-1">ASSEMBLY</h3>
            <p className="text-[18px] leading-[32px] text-slate-700">
              Highest body; meets not less than once in 3 years. One member, one vote.
            </p>
          </div>

          {/* Link 1 */}
          <div className="w-[2px] h-6 md:h-8 bg-slate-900" />

          {/* COUNCIL */}
          <div className="w-[280px] md:w-[350px] border-2 border-slate-900 p-4 bg-white relative">
            <h3 className="text-[24px] leading-[36px] font-black uppercase mb-1">COUNCIL</h3>
            <p className="text-[18px] leading-[32px] text-slate-700">
              36 Contracting States elected by Assembly<br />
              (President elected by Council)
            </p>
          </div>

          {/* Branching */}
          <div className="relative flex flex-col items-center w-full">
            <div className="w-[2px] h-8 md:h-12 bg-slate-900" />
            
            {/* Horizontal Line connecting columns */}
            <div className="absolute top-8 md:top-12 w-[60%] md:w-[65%] h-[2px] bg-slate-900" />
            
            <div className="flex justify-between w-[60%] md:w-[65%]">
              <div className="w-[2px] h-8 md:h-12 bg-slate-900" />
              <div className="w-[2px] h-8 md:h-12 bg-slate-900" />
            </div>

            <div className="flex gap-8 md:gap-16 items-start -mt-[2px] w-full justify-center">
              
              {/* LEFT COLUMN */}
              <div className="flex flex-col items-center w-[300px] md:w-[400px]">
                <div className="w-full border-2 border-slate-900 p-4 bg-white mb-6">
                  <h3 className="text-[24px] leading-[36px] font-black uppercase mb-1">COMMISSIONS AND COMMITTEES</h3>
                  <p className="text-[18px] leading-[32px] text-slate-500 font-bold">(9 to 15 members each)</p>
                </div>
                
                <div className="self-start ml-2 md:ml-4 border-l-2 border-slate-900 pl-3 md:pl-5 space-y-4 relative">
                  {[
                    "Air Navigation Commission (19 members)",
                    "Air Transport Committee",
                    "Legal Committee",
                    "Committee on Joint Support",
                    "Finance Committee",
                    "Committee on Unlawful Interference"
                  ].map((text, idx) => (
                    <div key={idx} className="relative py-1">
                      <div className="absolute left-[-15px] md:left-[-22px] top-1/2 w-3 md:w-4 h-[2px] bg-slate-900" />
                      <p className="text-[18px] leading-[32px] font-bold text-slate-800">{text}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* RIGHT COLUMN */}
              <div className="flex flex-col items-center w-[300px] md:w-[400px]">
                {/* THE SECRETARIAT BOX */}
                <div className="w-full border-2 border-slate-900 p-4 bg-white mb-6 relative z-10">
                  <h3 className="text-[24px] leading-[36px] font-black uppercase mb-1">THE SECRETARIAT</h3>
                  <p className="text-[18px] leading-[32px] text-slate-500 font-bold">(Secretary-General appointed by Council)</p>
                </div>

                <div className="self-start ml-2 md:ml-4 border-l-2 border-slate-900 pl-3 md:pl-5 space-y-4 relative">
                  {[
                    "Air Navigation Bureau",
                    "Air Transport Bureau",
                    "Technical Assistance Bureau",
                    "Legal Bureau",
                    "Bureau of Administration and Services"
                  ].map((text, idx) => (
                    <div key={idx} className="relative py-1">
                      <div className="absolute left-[-15px] md:left-[-22px] top-1/2 w-3 md:w-4 h-[2px] bg-slate-900" />
                      <p className="text-[18px] leading-[32px] font-bold text-slate-800">{text}</p>
                    </div>
                  ))}
                </div>
              </div>

            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
