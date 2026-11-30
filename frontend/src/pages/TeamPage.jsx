const members = [
  { name: 'Felipe Gabriel', initials: 'FG' },
  { name: 'Jefferson Silva', initials: 'JS' },
  { name: 'Lucas Fernando', initials: 'LF' },
  { name: 'Mauricio Santos', initials: 'MS' },
];

export default function TeamPage() {
  return (
    <>
      <section className="page-intro">
        <p className="eyebrow">NOSSA EQUIPE</p>
        <h1>Integrantes do grupo</h1>
        <p>
          Equipe responsável pelo projeto de autenticação distribuída com
          Amazon Cognito.
        </p>
      </section>

      <section className="team-grid" aria-label="Integrantes do grupo">
        {members.map((member) => (
          <article className="member-card" key={member.name}>
            <div className="member-avatar" aria-hidden="true">
              {member.initials}
            </div>
            <h2>{member.name}</h2>
            <p>Integrante do projeto</p>
          </article>
        ))}
      </section>

      <p className="team-note">Projeto acadêmico • Sistemas Distribuídos</p>
    </>
  );
}
